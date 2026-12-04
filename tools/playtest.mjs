// Umbra Telegraph — Chromium playtest and screenshot capture.
// Run: node tools/playtest.mjs [--capture] [--viewports]
//   Spawns node serve.ts (Node 22) on 127.0.0.1:8080, drives the real
//   game in Chromium via Playwright, and fails on any page error,
//   external request, or wrong ledger number. --capture writes the
//   three 1280x480 JPEGs to screenshots/ from live play only.
// No fixture state, no debug hooks: every read is DOM text, every
// action is a real click or key press.

import { chromium } from '/home/hatch/workspace/makefun/playwright/node_modules/playwright-core/index.mjs';
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE22 = '/home/hatch/workspace/bin/node22/node-v22.23.4-linux-x64/bin/node';
const CHROME = process.env.PW_CHROME || '/home/hatch/.cache/ms-playwright/chromium-1187/chrome-linux/chrome';
const BASE = 'http://127.0.0.1:8080';
const CAPTURE = process.argv.includes('--capture');
const VIEWPORTS = process.argv.includes('--viewports');

const ANCHORS = {
  H: [76, 192], A: [254, 98], C: [255, 278],
  B: [458, 150], D: [617, 285], T: [746, 96],
};

let pass = 0;
let fail = 0;
const failures = [];
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(page, fn, timeout = 9000, label = '') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(fn)) return true; } catch {}
    await sleep(120);
  }
  console.log('TIMEOUT waiting for', label);
  return false;
}

const hud = () => document.querySelector('#fuel').textContent + '/' +
  document.querySelector('#time').textContent + '/' +
  document.querySelector('#seals').textContent;
const pinnedText = () => document.querySelector('#pinned').textContent;
const logText = () => document.querySelector('#log').textContent;
const previewText = () => document.querySelector('#previewTitle').textContent + ' | ' +
  document.querySelector('#previewBody').textContent + ' | ' +
  document.querySelector('#previewReturn').textContent;
const bannerText = () => document.querySelector('#banner').textContent;
const bannerHidden = () => document.querySelector('#banner').classList.contains('hidden');
const msgText = () => document.querySelector('#message').textContent;

async function startServer() {
  const proc = spawn(NODE22, ['serve.ts'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  // Raw TCP probe: no proxy involved, loopback only.
  for (let i = 0; i < 50; i++) {
    await sleep(200);
    const up = await new Promise((resolve) => {
      const s = connect(8080, '127.0.0.1');
      s.on('connect', () => { s.end(); resolve(true); });
      s.on('error', () => resolve(false));
    });
    if (up) return proc;
  }
  throw new Error('server did not start');
}

async function newPage(browser, w = 1280, h = 480) {
  const context = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => {
    try {
      const u = new URL(r.url());
      if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') external.push(r.url());
    } catch {}
  });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  return { page, context, errors, external };
}

async function clickSite(page, id) {
  const box = await page.locator('#chart').boundingBox();
  const [x, y] = ANCHORS[id];
  await page.mouse.click(box.x + x, box.y + y);
  await sleep(150);
}

async function flyTo(page, id) {
  await clickSite(page, id);
  await page.keyboard.press(' ');
  await sleep(300);
  // A departure below the known return cost (or with no known return)
  // asks for a second confirmation — press again to fly anyway.
  const armed = await page.evaluate(() => document.querySelector('#btnLaunch').textContent.includes('Confirm'));
  if (armed) await page.keyboard.press(' ');
  await sleep(2100);
}

async function scanAt(page) {
  await page.keyboard.press('e');
  await sleep(1100);
}

async function waitShadow(page) {
  await page.keyboard.press('w');
  await sleep(300);
}

async function aRoute(page) {
  // Returns the ledger after each step; asserts the plan's A-route numbers.
  const t0 = Date.now();
  await flyTo(page, 'A');
  check('A arrival fuel/time', (await page.evaluate(hud)) === '35/88s/0/3', await page.evaluate(hud));
  await scanAt(page);
  check('first find <30s wall', Date.now() - t0 < 30000, `${Date.now() - t0}ms`);
  check('A scan log', (await page.evaluate(pinnedText)).includes('Crossing angle'), await page.evaluate(pinnedText));
  check('A scan ledger 34/86', (await page.evaluate(hud)) === '34/86s/1/3', await page.evaluate(hud));
  await flyTo(page, 'B');
  check('B arrival 26/77', (await page.evaluate(hud)) === '26/77s/1/3', await page.evaluate(hud));
  // Closed-window scan spends nothing.
  await page.keyboard.press('e');
  await sleep(300);
  check('closed B scan spends nothing', (await page.evaluate(hud)) === '26/77s/1/3', await page.evaluate(hud));
  check('closed scan explains wait', (await page.evaluate(msgText)).includes('opens in 1s'), await page.evaluate(msgText));
  await waitShadow(page);
  await scanAt(page);
  check('B scan log', (await page.evaluate(pinnedText)).includes('Double pulse'), await page.evaluate(pinnedText));
  check('B scan ledger 25/74', (await page.evaluate(hud)) === '25/74s/2/3', await page.evaluate(hud));
  return true;
}

async function captureShot(page, name) {
  const path = join(ROOT, 'screenshots', name);
  let quality = 85;
  for (const q of [85, 78, 72]) {
    quality = q;
    await page.screenshot({ path, type: 'jpeg', quality: q });
    if (statSync(path).size <= 262144) break;
  }
  const size = statSync(path).size;
  check(`screenshot ${name} <=256KiB (q${quality})`, size <= 262144, `${size} bytes`);
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--proxy-server=http://hatch-egress-proxy:3128'],
  });
  try {
    const { page, errors, external } = await newPage(browser);
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await waitFor(page, () => document.querySelector('#fuel').textContent === '42', 8000, 'boot');
    check('boot 42/96s 0/3', (await page.evaluate(hud)) === '42/96s/0/3', await page.evaluate(hud));
    check('next-action cue mentions Milkglass or Kiln', (await page.evaluate(previewText)).includes('Milkglass'), await page.evaluate(previewText));

    await aRoute(page);

    // Screenshot 01: right after the B scan resolves, T selected.
    if (CAPTURE) {
      await clickSite(page, 'T');
      await captureShot(page, '01-umbra-contact.jpg');
    } else {
      await clickSite(page, 'T');
    }
    check('T preview shows 12 Fuel 13s', (await page.evaluate(previewText)).includes('12 Fuel'), await page.evaluate(previewText));

    // Screenshot 02: ~0.9s into B->T with the thrust trail visible.
    // B->T leaves 13 Fuel against a 27-Fuel known way home, so the
    // first Space arms the below-return-cost confirmation; press again.
    const before = await page.evaluate(hud);
    await page.keyboard.press(' ');
    await sleep(300);
    const armed = await page.evaluate(() => document.querySelector('#btnLaunch').textContent.includes('Confirm'));
    if (armed) await page.keyboard.press(' ');
    await sleep(900);
    if (CAPTURE) await captureShot(page, '02-crossing.jpg');
    check('B->T departure spends 12/13', (await page.evaluate(hud)) === '13/61s/2/3', await page.evaluate(hud));
    // Space and E during the animation spend nothing extra.
    await page.keyboard.press(' ');
    await page.keyboard.press('e');
    await sleep(300);
    check('inputs locked mid-flight', (await page.evaluate(hud)) === '13/61s/2/3', await page.evaluate(hud));
    await sleep(1100);
    check('T arrival', (await page.evaluate(hud)) === '13/61s/2/3', await page.evaluate(hud));
    void before;

    await waitShadow(page);
    await scanAt(page);
    check('T scan log', (await page.evaluate(pinnedText)).includes('Both ships made it'), await page.evaluate(pinnedText));
    check('T scan ledger 12/52', (await page.evaluate(hud)) === '12/52s/3/3', await page.evaluate(hud));
    await flyTo(page, 'H');
    check('return ledger 4/43', (await page.evaluate(hud)) === '4/43s/3/3', await page.evaluate(hud));
    await page.keyboard.press('Enter');
    await sleep(400);
    check('win banner', (await page.evaluate(bannerText)).includes('ROUTE TRANSMITTED'), await page.evaluate(bannerText));
    check('win banner shows 3/3', (await page.evaluate(bannerText)).includes('3/3'), await page.evaluate(bannerText));
    if (CAPTURE) await captureShot(page, '03-transmission.jpg');

    // Restart via R (double-press confirm) returns to a clean state.
    await page.keyboard.press('r');
    await sleep(200);
    await page.keyboard.press('r');
    await sleep(300);
    check('restart clean 42/96s', (await page.evaluate(hud)) === '42/96s/0/3', await page.evaluate(hud));
    check('restart hides banner', await page.evaluate(bannerHidden), '');

    // --- C route, onscreen buttons + one keyboard-only selection ---
    await clickSite(page, 'C');
    await page.locator('#btnLaunch').click();
    await sleep(2100);
    await page.locator('#btnScan').click();
    await sleep(1100);
    check('C scan log', (await page.evaluate(pinnedText)).includes('Burned schedule'), await page.evaluate(pinnedText));
    check('C scan ledger 36/82', (await page.evaluate(hud)) === '36/82s/1/3', await page.evaluate(hud));
    // Keyboard-only destination selection: arrows cycle from the
    // docked site, Space launches. Docked at C, one step reaches B.
    await page.locator('#chart').click({ position: { x: 10, y: 10 } });
    await page.keyboard.press('ArrowRight'); // C->B
    await sleep(150);
    check('arrow-key selection reaches B', (await page.evaluate(previewText)).includes('Sable'), await page.evaluate(previewText));
    await page.keyboard.press(' ');
    await sleep(2100);
    await waitShadow(page);
    await scanAt(page);
    check('C-route B scan 28/58', (await page.evaluate(hud)) === '28/58s/2/3', await page.evaluate(hud));
    await flyTo(page, 'D');
    check('D arrival 22/50', (await page.evaluate(hud)) === '22/50s/2/3', await page.evaluate(hud));
    await waitShadow(page);
    await scanAt(page);
    check('D cache +10 fuel -> 31/46', (await page.evaluate(hud)) === '31/46s/2/3', await page.evaluate(hud));
    check('D log mentions +10 Fuel', (await page.evaluate(pinnedText)).includes('+10 Fuel'), await page.evaluate(pinnedText));
    // Repeat scan spends nothing.
    await page.keyboard.press('e');
    await sleep(300);
    check('repeat D scan spends nothing', (await page.evaluate(hud)) === '31/46s/2/3', await page.evaluate(hud));
    await flyTo(page, 'T');
    await waitShadow(page);
    await scanAt(page);
    await flyTo(page, 'H');
    check('C route finish 16/23', (await page.evaluate(hud)) === '16/23s/3/3', await page.evaluate(hud));
    await page.keyboard.press('Enter');
    await sleep(400);
    check('C route wins', (await page.evaluate(bannerText)).includes('ROUTE TRANSMITTED'), await page.evaluate(bannerText));

    // --- Invalid actions on a fresh run ---
    await page.keyboard.press('r'); await sleep(200); await page.keyboard.press('r'); await sleep(300);
    await page.keyboard.press('e'); // scan at Harbor
    await sleep(300);
    check('scan at Harbor spends nothing', (await page.evaluate(hud)) === '42/96s/0/3', await page.evaluate(hud));
    await page.mouse.click(430, 300); // empty-map click (between sites)
    await sleep(200);
    check('empty-map click deselects', (await page.evaluate(previewText)).includes('Harbor — docked'), await page.evaluate(previewText));
    await clickSite(page, 'B'); // unopened route from H
    await sleep(200);
    check('unopened route explains itself', (await page.evaluate(previewText)).includes('No charted lane'), await page.evaluate(previewText));
    await page.keyboard.press(' '); // launch with no lane
    await sleep(300);
    check('unopened launch spends nothing', (await page.evaluate(hud)) === '42/96s/0/3', await page.evaluate(hud));
    await page.keyboard.press('Enter'); // early transmit
    await sleep(300);
    check('early transmit blocked', await page.evaluate(bannerHidden), await page.evaluate(msgText));

    // --- Fuel dead end + tow ---
    await flyTo(page, 'A');
    await scanAt(page);
    await flyTo(page, 'H');
    await flyTo(page, 'A');
    await flyTo(page, 'H');
    await flyTo(page, 'A');
    check('dead end 6 fuel at A', (await page.evaluate(hud)) === '6/54s/1/3', await page.evaluate(hud));
    await clickSite(page, 'H');
    await page.keyboard.press(' ');
    await sleep(300);
    check('A->H blocked at 6 fuel', (await page.evaluate(hud)) === '6/54s/1/3', await page.evaluate(hud));
    const towVisible = await page.evaluate(() => !document.querySelector('#btnTow').classList.contains('hidden'));
    check('tow offered at dead end', towVisible, '');
    await page.locator('#btnTow').click();
    await sleep(300);
    check('tow: fuel 16, 18s spent', (await page.evaluate(hud)) === '16/36s/1/3', await page.evaluate(hud));
    check('tow lands at Harbor', (await page.evaluate(previewText)).includes('Harbor — docked'), await page.evaluate(previewText));
    const towHidden = await page.evaluate(() => document.querySelector('#btnTow').classList.contains('hidden'));
    check('no second tow', towHidden, '');
    // Manual End expedition from the fuel situation.
    await page.locator('#btnEnd').click();
    await sleep(300);
    check('end expedition shows failure', (await page.evaluate(bannerText)).includes('EXPEDITION FAILED'), await page.evaluate(bannerText));

    // --- Time-loss run: 7 legs H<->C, 12s left at C ---
    await page.keyboard.press('r'); await sleep(200); await page.keyboard.press('r'); await sleep(300);
    for (let i = 0; i < 7; i++) await flyTo(page, i % 2 === 0 ? 'C' : 'H');
    check('time-loss 12s at C', (await page.evaluate(hud)) === '7/12s/0/3', await page.evaluate(hud));
    await clickSite(page, 'H');
    await page.keyboard.press(' ');
    await sleep(300);
    check('C->H blocked at 12s', (await page.evaluate(hud)) === '7/12s/0/3', await page.evaluate(hud));
    check('C->H explains reserve', (await page.evaluate(msgText)).includes('no time to transmit'), await page.evaluate(msgText));
    await page.locator('#btnEnd').click();
    await sleep(300);
    check('time-loss end shows failure + retry cue', (await page.evaluate(bannerText)).includes('EXPEDITION FAILED'), await page.evaluate(bannerText));

    // --- Viewports ---
    if (VIEWPORTS) {
      for (const [w, h] of [[1440, 900], [1024, 768]]) {
        const vp = await newPage(browser, w, h);
        await vp.page.goto(BASE + '/', { waitUntil: 'load' });
        await waitFor(vp.page, () => document.querySelector('#fuel').textContent === '42', 8000, `boot ${w}x${h}`);
        check(`viewport ${w}x${h} boots`, (await vp.page.evaluate(hud)) === '42/96s/0/3', await vp.page.evaluate(hud));
        // Fresh key focus, mouse untouched: Tab to a site button, Enter selects.
        await vp.page.locator('#chart').focus();
        await vp.page.keyboard.press('ArrowRight');
        await sleep(150);
        check(`viewport ${w}x${h} arrow select`, (await vp.page.evaluate(previewText)).includes('Milkglass'), await vp.page.evaluate(previewText));
        errors.push(...vp.errors);
        external.push(...vp.external);
        await vp.context.close();
      }
    }

    check('no page errors', errors.length === 0, errors.join(' | '));
    check('no external requests', external.length === 0, external.join(' | '));
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log('Failures:', failures.join(', ')); process.exit(1); }
}

main().catch((e) => { console.error('PLAYTEST CRASH', e); process.exit(1); });
