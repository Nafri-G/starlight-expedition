// Umbra Telegraph — the game controller: input, animation, HUD.
// Binds mouse, keyboard and buttons to the expedition rules, runs the
// flight and scan animations, and keeps every number on screen honest.

import { NODES, SCAN_MS, SITE_ORDER } from './config.js';
import { SITES, previewRoute } from './world.js';
import { getScanWindow } from './scan.js';
import { latestFinding, sealCount } from './log.js';
import {
  createExpedition, commitAction, resolveScan, checkTerminal,
  affordableLanes, canTow, isStuck,
} from './expedition.js';
import { drawChart } from './render.js';
import { beginBurn, advanceFlight, advanceWake, flightAngle } from './ship.js';

export function bindControls(game) {
  const canvas = document.getElementById('chart');
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    game.clickChart(x, y);
  });
  document.querySelectorAll('.siteBtn').forEach((b) => {
    b.addEventListener('click', () => game.selectSite(b.dataset.site));
  });
  document.getElementById('btnLaunch').addEventListener('click', () => game.launch());
  document.getElementById('btnScan').addEventListener('click', () => game.scan());
  document.getElementById('btnWait').addEventListener('click', () => game.wait());
  document.getElementById('btnTransmit').addEventListener('click', () => game.transmit());
  document.getElementById('btnTow').addEventListener('click', () => game.tow());
  document.getElementById('btnEnd').addEventListener('click', () => game.endExpedition());
  document.getElementById('btnRestart').addEventListener('click', () => game.restart());
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === ' ') { e.preventDefault(); game.launch(); }
    else if (e.key === 'e' || e.key === 'E') game.scan();
    else if (e.key === 'w' || e.key === 'W') game.wait();
    else if (e.key === 'Enter') game.transmit();
    else if (e.key === 'r' || e.key === 'R') game.restart();
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); game.cycleSite(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); game.cycleSite(-1); }
  });
}

export function updateHud(game) {
  const s = game.state;
  document.getElementById('fuel').textContent = String(s.fuel);
  document.getElementById('time').textContent = `${s.timeLeft}s`;
  document.getElementById('seals').textContent = `${sealCount(s.seals)}/3`;
  document.getElementById('fuel').parentElement.classList.toggle('warn', s.fuel <= 10);
  document.getElementById('fuel').parentElement.classList.toggle('bad', s.fuel <= 5);
  document.getElementById('time').parentElement.classList.toggle('warn', s.timeLeft <= 20);
  document.getElementById('time').parentElement.classList.toggle('bad', s.timeLeft <= 10);
  const obj = document.getElementById('objective');
  if (s.status === 'won') obj.textContent = 'Route transmitted — the evacuation route is home.';
  else if (s.status === 'failed') obj.textContent = 'Expedition failed — press R to fly again.';
  else obj.textContent = `Recover 3 seals · Transmit at Harbor — ${sealCount(s.seals)}/3 seals`;

  const found = latestFinding(s.log);
  const pinned = document.getElementById('pinned');
  if (found) {
    pinned.innerHTML = '';
    const t = document.createElement('span');
    t.textContent = found.title;
    const eff = document.createElement('span');
    eff.className = 'effect';
    eff.textContent = found.effect;
    pinned.append(t, eff);
  }
  const logEl = document.getElementById('log');
  logEl.innerHTML = '';
  // Two rows fit under the pinned finding: each carries the story text.
  for (const row of s.log.slice(0, 2)) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = `${row.title} · `;
    li.append(b, document.createTextNode(row.text));
    logEl.append(li);
  }
  document.querySelectorAll('.siteBtn').forEach((b) => {
    b.setAttribute('aria-pressed', String(s.selected === b.dataset.site));
  });
  game.updateButtons();
  game.updatePreview();
}

export function startGame() {
  const canvas = document.getElementById('chart');
  const ctx = canvas.getContext('2d');
  const game = {
    state: createExpedition(),
    busy: false,
    flight: null,
    scanPulse: null,
    afterglow: null,
    trail: [],
    reveal: [],
    revealAt: 0,
    shipPos: { ...NODES.H },
    shipAngle: -Math.PI / 2,
    thrust: 0,
    confirmLaunch: false,
    confirmRestart: false,
    message: '',
    messageTimer: 0,
  };

  game.say = (text) => {
    game.message = text;
    document.getElementById('message').textContent = text;
    clearTimeout(game.messageTimer);
    game.messageTimer = setTimeout(() => {
      document.getElementById('message').textContent = '';
    }, 6000);
  };

  game.clickChart = (x, y) => {
    if (game.busy || game.state.status !== 'playing') return;
    let best = null;
    let bestD = 48;
    for (const id of Object.keys(NODES)) {
      const n = NODES[id];
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { best = id; bestD = d; }
    }
    if (best) game.selectSite(best);
    else {
      game.state.selected = null;
      game.confirmLaunch = false;
      game.say('Empty space — pick a named site to fly to.');
      updateHud(game);
    }
  };

  game.selectSite = (id) => {
    if (game.busy || game.state.status !== 'playing') return;
    game.state.selected = id;
    game.confirmLaunch = false;
    if (id === game.state.location) game.say(`Docked at ${SITES[id].name}.`);
    updateHud(game);
  };

  // Arrow keys cycle the site selection, so the whole game is playable
  // from the keyboard alone without tabbing through every button.
  game.cycleSite = (dir) => {
    if (game.busy || game.state.status !== 'playing') return;
    const base = game.state.selected || game.state.location;
    const idx = SITE_ORDER.indexOf(base);
    const next = SITE_ORDER[(idx + dir + SITE_ORDER.length) % SITE_ORDER.length];
    game.selectSite(next);
  };

  game.updatePreview = () => {
    const s = game.state;
    const title = document.getElementById('previewTitle');
    const body = document.getElementById('previewBody');
    const ret = document.getElementById('previewReturn');
    ret.className = 'preview-return';
    if (s.status === 'won') {
      title.textContent = 'ROUTE TRANSMITTED';
      body.textContent = `Three seals home. Fuel ${s.fuel} · Time ${s.timeLeft}s left.`;
      ret.textContent = '';
      return;
    }
    if (s.status === 'failed') {
      title.textContent = 'EXPEDITION FAILED';
      body.textContent = s.failReason || '';
      ret.textContent = 'Press R or Restart to fly again.';
      return;
    }
    if (game.flight && game.flightTo) {
      title.textContent = `En route — ${SITES[game.flightTo].name}`;
      body.textContent = 'Burning across the dark — the tug brakes itself onto the anchor.';
      ret.textContent = '';
      return;
    }
    const sel = s.selected;
    if (!sel) {
      title.textContent = `${SITES[s.location].name} — docked`;
      if (s.location === 'H') {
        body.textContent = sealCount(s.seals) >= 3
          ? 'All three seals aboard. Press Enter or Transmit to send the route home.'
          : 'Pick a named site. Milkglass and Kiln are always open for a first scan.';
      } else if (!s.scanned[s.location]) {
        const win = getScanWindow(s.location, s.elapsed);
        body.textContent = win.open
          ? `${SITES[s.location].name} is in shadow now — press E to scan.`
          : `${SITES[s.location].name} shadow opens in ${win.opensIn}s — press W to wait for it.`;
      } else {
        body.textContent = `${SITES[s.location].name} is recorded. Pick the next site.`;
      }
      ret.textContent = '';
      return;
    }
    if (sel === s.location) {
      title.textContent = `${SITES[sel].name} — docked`;
      body.textContent = s.scanned[sel] ? 'Already recorded.' : 'You are here. Scan with E when the shadow is open.';
      ret.textContent = '';
      return;
    }
    const p = previewRoute(s, sel);
    title.textContent = `${SITES[sel].name} — ${p.ok ? `${p.fuel} Fuel · ${p.time}s` : 'no lane'}`;
    if (!p.ok) {
      body.textContent = p.message;
      ret.textContent = '';
      return;
    }
    body.textContent = `Fly there: ${p.fuel} Fuel, ${p.time}s. Left after: ${p.fuelLeft} Fuel, ${p.timeLeft}s.`;
    if (p.returnUnknown) {
      ret.textContent = 'Return signal here — no known route home from there yet. Launch again to confirm.';
      ret.classList.add('warn');
    } else if (p.returnRoute) {
      const back = p.returnRoute.path.join(' → ');
      ret.textContent = `Cheapest way home: ${back} · ${p.returnRoute.fuel} Fuel, ${p.returnRoute.time}s.`;
      if (p.fuelLeft < p.returnRoute.fuel || p.timeLeft < p.returnRoute.time + 1) {
        ret.textContent += ' Warning: below return cost.';
        ret.classList.add('warn');
      }
    }
  };

  game.updateButtons = () => {
    const s = game.state;
    const busy = game.busy;
    const playing = s.status === 'playing';
    const sel = s.selected;
    const launch = document.getElementById('btnLaunch');
    const scan = document.getElementById('btnScan');
    const wait = document.getElementById('btnWait');
    const transmit = document.getElementById('btnTransmit');
    const tow = document.getElementById('btnTow');
    launch.disabled = !playing || busy || !sel || sel === s.location;
    launch.textContent = game.confirmLaunch ? 'Confirm launch?' : 'Launch';
    launch.classList.toggle('armed', game.confirmLaunch);
    let scanOk = false;
    let waitOk = false;
    if (playing && !busy && s.location !== 'H' && !s.scanned[s.location]) {
      const win = getScanWindow(s.location, s.elapsed);
      scanOk = win.open;
      waitOk = !win.open;
    }
    scan.disabled = !scanOk;
    wait.disabled = !waitOk;
    transmit.disabled = !playing || busy || s.location !== 'H' || sealCount(s.seals) < 3;
    const stuck = isStuck(s);
    tow.classList.toggle('hidden', !(playing && stuck && canTow(s)));
    tow.disabled = !(playing && stuck && canTow(s));
    document.getElementById('btnEnd').disabled = !playing || busy;
    document.getElementById('btnRestart').textContent = game.confirmRestart ? 'Confirm restart?' : 'Restart';
    document.getElementById('btnRestart').classList.toggle('armed', game.confirmRestart);
  };

  game.launch = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const to = s.selected;
    if (!to || to === s.location) return;
    const origin = NODES[s.location];
    const res = commitAction(s, { type: 'travel', to, confirmed: game.confirmLaunch });
    if (!res.ok) {
      if (res.confirm) {
        game.confirmLaunch = true;
        game.say(res.message);
        updateHud(game);
        return;
      }
      game.say(res.message);
      updateHud(game);
      return;
    }
    game.confirmLaunch = false;
    game.busy = true;
    game.flightTo = to;
    game.flight = beginBurn(origin, NODES[to], performance.now());
    game.shipAngle = flightAngle(game.flight);
    game.trail = [];
    updateHud(game);
  };

  game.scan = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const res = commitAction(s, { type: 'scan' });
    if (!res.ok) {
      game.say(res.message);
      updateHud(game);
      return;
    }
    game.busy = true;
    game.scanPulse = { site: res.site, start: performance.now(), duration: SCAN_MS };
    game.pendingScan = res.site;
    updateHud(game);
  };

  game.wait = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const res = commitAction(s, { type: 'wait' });
    if (!res.ok) {
      game.say(res.message);
      updateHud(game);
      return;
    }
    game.say(`Waited ${res.waited}s for the shadow at ${SITES[res.site].name}.`);
    updateHud(game);
  };

  game.transmit = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const res = commitAction(s, { type: 'transmit' });
    if (!res.ok) {
      game.say(res.message);
      updateHud(game);
      return;
    }
    showBanner(game, false);
    updateHud(game);
  };

  game.tow = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const res = commitAction(s, { type: 'tow' });
    if (!res.ok) {
      game.say(res.message);
      updateHud(game);
      return;
    }
    game.shipPos = { ...NODES.H };
    game.shipAngle = -Math.PI / 2;
    game.say('Towed to Harbor — 18s, fuel reset to 16. Discoveries kept.');
    updateHud(game);
  };

  game.endExpedition = () => {
    if (game.busy || game.state.status !== 'playing') return;
    const s = game.state;
    const reason = s.fuel <= 0
      ? 'Out of fuel — the tug cannot fly on.'
      : s.timeLeft <= 1
        ? 'Out of time — the expedition window closed.'
        : 'Expedition ended by the pilot.';
    commitAction(s, { type: 'end', reason });
    showBanner(game, true);
    updateHud(game);
  };

  game.restart = () => {
    if (game.busy) return;
    if (game.state.status === 'playing' && !game.confirmRestart) {
      game.confirmRestart = true;
      game.say('Restart? This clears the run — press R again to confirm.');
      updateHud(game);
      return;
    }
    game.confirmRestart = false;
    game.confirmLaunch = false;
    game.state = createExpedition();
    game.flight = null;
    game.flightTo = null;
    game.scanPulse = null;
    game.afterglow = null;
    game.pendingScan = null;
    game.trail = [];
    game.reveal = [];
    game.shipPos = { ...NODES.H };
    game.shipAngle = -Math.PI / 2;
    game.thrust = 0;
    document.getElementById('banner').classList.add('hidden');
    game.say('New expedition — 42 Fuel, 96s. Milkglass or Kiln first.');
    updateHud(game);
  };

  function showBanner(game, failed) {
    const s = game.state;
    const b = document.getElementById('banner');
    b.classList.toggle('fail', failed);
    if (!failed) {
      const route = ['H', 'A', 'C', 'B', 'T'].filter((id) => s.scanned[id] || id === 'H');
      b.innerHTML = '';
      const h = document.createElement('h2');
      h.textContent = 'ROUTE TRANSMITTED';
      const p = document.createElement('p');
      p.textContent = `3/3 seals · ${s.fuel} Fuel · ${s.timeLeft}s · ${route.join(' → ')} → H`;
      b.append(h, p);
    } else {
      b.innerHTML = '';
      const h = document.createElement('h2');
      h.textContent = 'EXPEDITION FAILED';
      const p = document.createElement('p');
      p.textContent = `${s.failReason} Press R to fly again.`;
      b.append(h, p);
    }
    b.classList.remove('hidden');
  }

  function tick(now) {
    const s = game.state;
    const view = {
      nowMs: now,
      shipPos: game.shipPos,
      shipAngle: game.shipAngle,
      thrust: game.thrust,
      trail: game.trail,
      scanPulse: game.scanPulse,
      afterglow: game.afterglow,
      reveal: game.reveal,
      revealAt: game.revealAt,
    };
    if (game.flight) {
      const step = advanceFlight(game.flight, now);
      game.shipPos = { x: step.x, y: step.y };
      game.thrust = step.thrust;
      advanceWake(game.trail, game.shipPos, !step.done);
      if (step.done) {
        game.flight = null;
        game.flightTo = null;
        game.thrust = 0;
        game.shipPos = { ...NODES[s.location] };
        game.busy = false;
        updateHud(game);
      }
    }
    if (game.scanPulse) {
      const done = now - game.scanPulse.start >= game.scanPulse.duration;
      if (done) {
        const site = game.pendingScan;
        game.scanPulse = null;
        game.pendingScan = null;
        game.busy = false;
        const out = resolveScan(s, site);
        if (out) {
          game.reveal = out.opened.map((l) => `${l.a}-${l.b}`.split('-').sort().join('-'));
          game.revealAt = now;
          game.afterglow = { site, start: now };
          game.say(`${out.found.title} — ${out.found.effect}`);
        }
        const term = checkTerminal(s);
        if (term) showBanner(game, true);
        updateHud(game);
      }
    }
    drawChart(ctx, s, view);
    requestAnimationFrame(tick);
  }

  bindControls(game);
  updateHud(game);
  requestAnimationFrame(tick);
  return game;
}

startGame();
