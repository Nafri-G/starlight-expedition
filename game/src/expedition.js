// Umbra Telegraph — the expedition: state, actions, outcomes.
// One state object, one commit point. Every action is validated here
// before anything is spent; invalid, repeated and unaffordable actions
// spend nothing. Time and fuel only move on commit.

import {
  START_FUEL, START_TIME, MAX_FUEL, MIN_TIME_TO_TRANSMIT,
  SCAN_FUEL, SCAN_TIME, TOW_TIME, TOW_FUEL,
} from './config.js';
import { SITES, LANES, laneKey, findLane, previewRoute, unlockLane, estimateReturn } from './world.js';
import { getScanWindow, beginScan, scanFindings } from './scan.js';
import { recordDiscovery, recordNote, sealCount } from './log.js';

export function createExpedition() {
  const unlocked = {};
  for (const lane of LANES) {
    if (lane.unlock === null) unlocked[laneKey(lane.a, lane.b)] = true;
  }
  return {
    location: 'H',
    fuel: START_FUEL,
    timeLeft: START_TIME,
    elapsed: 0,
    seals: { first: null, B: false, T: false },
    scanned: {},
    unlocked,
    cacheTaken: false,
    towUsed: false,
    status: 'playing',
    failReason: null,
    log: [],
    selected: null,
    needsConfirm: false,
  };
}

function spend(state, fuel, time) {
  state.fuel -= fuel;
  state.timeLeft -= time;
  state.elapsed += time;
}

// Lanes the tug can afford from here right now.
export function affordableLanes(state) {
  return LANES.filter((l) => {
    if (!state.unlocked[laneKey(l.a, l.b)]) return false;
    const at = l.a === state.location || l.b === state.location;
    return at && state.fuel >= l.fuel && state.timeLeft - l.time >= MIN_TIME_TO_TRANSMIT;
  });
}

// True when no move, scan or wait can make progress any more.
export function isStuck(state) {
  if (state.status !== 'playing') return false;
  if (affordableLanes(state).length > 0) return false;
  const here = state.location;
  if (here !== 'H' && !state.scanned[here]) {
    const check = beginScan(here, state);
    if (check.ok) return false;
  }
  return true;
}

// The one-use tow: only when it can leave at least 1s to transmit with.
export function canTow(state) {
  return !state.towUsed && state.location !== 'H' && state.timeLeft - TOW_TIME >= MIN_TIME_TO_TRANSMIT;
}

export function resolveOutcome(state) {
  if (state.status === 'won') return { outcome: 'won' };
  if (state.status === 'failed') return { outcome: 'failed', reason: state.failReason };
  return null;
}

// Commit one player action. Returns { ok, ... } or { ok: false, message }.
// Travel and wait deduct at commit; a scan deducts at commit and its
// finding is applied by resolveScan below after the pulse plays.
export function commitAction(state, action) {
  if (state.status !== 'playing') return { ok: false, message: 'The expedition is over — press R to restart.' };

  if (action.type === 'travel') {
    const to = action.to;
    if (to === state.location) return { ok: false, message: `Already docked at ${SITES[to].name}.` };
    const preview = previewRoute(state, to);
    if (!preview.ok) return { ok: false, message: preview.message };
    if (state.fuel < preview.fuel) return { ok: false, message: `Need ${preview.fuel} Fuel for ${SITES[to].name} — have ${state.fuel}.` };
    if (state.timeLeft - preview.time < MIN_TIME_TO_TRANSMIT) {
      return { ok: false, message: `That leg would leave no time to transmit. Keep ${MIN_TIME_TO_TRANSMIT}s in reserve.` };
    }
    if (preview.returnUnknown && !action.confirmed) {
      return { ok: false, confirm: true, message: `No known route home from ${SITES[to].name} yet — press Launch again to fly anyway.` };
    }
    if (preview.returnRoute && !action.confirmed &&
        (preview.fuelLeft < preview.returnRoute.fuel ||
         preview.timeLeft < preview.returnRoute.time + MIN_TIME_TO_TRANSMIT)) {
      return {
        ok: false,
        confirm: true,
        message: `That leaves ${preview.fuelLeft} Fuel / ${preview.timeLeft}s — below the ${preview.returnRoute.fuel} Fuel / ${preview.returnRoute.time}s known way home. Press Launch again to fly anyway.`,
      };
    }
    spend(state, preview.fuel, preview.time);
    state.location = to;
    state.selected = null;
    state.needsConfirm = false;
    return { ok: true, kind: 'travel', to, fuel: preview.fuel, time: preview.time };
  }

  if (action.type === 'scan') {
    const siteId = state.location;
    const check = beginScan(siteId, state);
    if (!check.ok) return { ok: false, message: check.message, opensIn: check.opensIn };
    spend(state, SCAN_FUEL, SCAN_TIME);
    return { ok: true, kind: 'scan', site: siteId };
  }

  if (action.type === 'wait') {
    const siteId = state.location;
    if (siteId === 'H') return { ok: false, message: 'Nothing to wait for at Harbor.' };
    if (state.scanned[siteId]) return { ok: false, message: 'Already recorded — no shadow to wait for here.' };
    const win = getScanWindow(siteId, state.elapsed);
    if (win.open) return { ok: false, message: 'The shadow is open now — press E to scan.' };
    if (state.timeLeft - win.opensIn < MIN_TIME_TO_TRANSMIT) {
      return { ok: false, message: `Waiting ${win.opensIn}s would leave no time to transmit.` };
    }
    spend(state, 0, win.opensIn);
    return { ok: true, kind: 'wait', site: siteId, waited: win.opensIn };
  }

  if (action.type === 'tow') {
    if (!canTow(state)) return { ok: false, message: 'The tow is spent, or there is no time left for it.' };
    if (!isStuck(state) && state.fuel > 0) {
      // Tow is a rescue, not a shortcut: only from a dead end.
      const lanes = affordableLanes(state);
      if (lanes.length > 0) return { ok: false, message: 'The tug can still fly — the tow is only for a dead end.' };
    }
    spend(state, 0, TOW_TIME);
    state.fuel = TOW_FUEL;
    state.location = 'H';
    state.towUsed = true;
    state.selected = null;
    recordNote(state.log, state.elapsed, 'Tow to Harbor', 'The tug is towed home. Discoveries kept; fuel reset to 16.');
    return { ok: true, kind: 'tow' };
  }

  if (action.type === 'transmit') {
    if (state.location !== 'H') return { ok: false, message: 'Transmit only from Harbor.' };
    if (sealCount(state.seals) < 3) {
      return { ok: false, message: `Need 3 seals to transmit — have ${sealCount(state.seals)}. Scan one of A/C, then B and T.` };
    }
    if (state.timeLeft < MIN_TIME_TO_TRANSMIT) return { ok: false, message: 'No time left to transmit.' };
    state.status = 'won';
    return { ok: true, kind: 'transmit' };
  }

  if (action.type === 'end') {
    state.status = 'failed';
    state.failReason = action.reason || 'Expedition ended by the pilot.';
    return { ok: true, kind: 'end' };
  }

  return { ok: false, message: 'Unknown action.' };
}

// Apply a scan's finding after the pulse resolves: seals, lanes, cache.
export function resolveScan(state, siteId) {
  const found = scanFindings(siteId);
  if (!found) return null;
  state.scanned[siteId] = true;
  if (found.seal === 'first') state.seals.first = siteId;
  if (found.seal === 'B') state.seals.B = true;
  if (found.seal === 'T') state.seals.T = true;
  const opened = unlockLane(state, siteId);
  if (found.fuelGrant > 0 && !state.cacheTaken) {
    state.fuel = Math.min(MAX_FUEL, state.fuel + found.fuelGrant);
    state.cacheTaken = true;
  }
  recordDiscovery(state.log, {
    elapsed: state.elapsed,
    site: siteId,
    title: found.title,
    text: found.text,
    effect: found.effect,
  });
  return { found, opened };
}

// When the run is stuck and the tow cannot help, the expedition fails
// outright instead of leaving the player hunting for a valid action.
export function checkTerminal(state) {
  if (state.status !== 'playing') return null;
  if (!isStuck(state)) return null;
  if (canTow(state)) return null;
  state.status = 'failed';
  state.failReason = state.timeLeft < MIN_TIME_TO_TRANSMIT + TOW_TIME
    ? 'Out of time — the expedition window closed before the route was finished.'
    : 'Out of fuel with no way home — the expedition is stranded.';
  return { outcome: 'failed', reason: state.failReason };
}

export function restartExpedition() {
  return createExpedition();
}

export { sealCount, estimateReturn };
