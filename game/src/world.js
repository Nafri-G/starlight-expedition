// Umbra Telegraph — the fixed system: nodes, lanes, route preview.
// Every lane is bidirectional. Two lanes are known at launch; the rest
// open when an eclipse scan reads the site that knows about them.

import { NODES } from './config.js';

export const SITES = NODES;

// fuel / mission seconds per lane. `unlock` names the site whose scan
// opens the lane; lanes without it are known from launch.
export const LANES = [
  { a: 'H', b: 'A', fuel: 7, time: 8, unlock: null },
  { a: 'H', b: 'C', fuel: 5, time: 12, unlock: null },
  { a: 'A', b: 'B', fuel: 8, time: 9, unlock: 'A' },
  { a: 'C', b: 'B', fuel: 7, time: 13, unlock: 'C' },
  { a: 'B', b: 'T', fuel: 12, time: 13, unlock: 'B' },
  { a: 'B', b: 'D', fuel: 6, time: 8, unlock: 'B' },
  { a: 'D', b: 'T', fuel: 6, time: 7, unlock: 'D' },
  { a: 'T', b: 'H', fuel: 8, time: 9, unlock: 'T' },
];

export function laneKey(a, b) {
  return [a, b].sort().join('-');
}

export function findLane(a, b) {
  return LANES.find((l) => laneKey(l.a, l.b) === laneKey(a, b)) ?? null;
}

export function laneKnownAtStart(lane) {
  return lane.unlock === null;
}

// Cheapest known fuel route home from `from`, over lanes the expedition
// has unlocked. Returns { fuel, time, path } or null when no lane home
// is known yet — an unverified return.
export function estimateReturn(unlocked, from) {
  if (from === 'H') return { fuel: 0, time: 0, path: ['H'] };
  const dist = { H: { fuel: 0, time: 0, path: ['H'] } };
  const open = new Set(Object.keys(SITES));
  while (open.size > 0) {
    let best = null;
    for (const id of open) {
      if (dist[id] && (best === null || dist[id].fuel < dist[best].fuel)) best = id;
    }
    if (best === null) break;
    open.delete(best);
    for (const lane of LANES) {
      if (!unlocked[laneKey(lane.a, lane.b)]) continue;
      const other = lane.a === best ? lane.b : lane.b === best ? lane.a : null;
      if (other === null) continue;
      const cand = {
        fuel: dist[best].fuel + lane.fuel,
        time: dist[best].time + lane.time,
        path: [...dist[best].path, other],
      };
      if (!dist[other] || cand.fuel < dist[other].fuel) dist[other] = cand;
    }
  }
  return dist[from] ?? null;
}

// Preview a direct flight: cost, projected remaining budget, and the
// cheapest known route home from the destination.
export function previewRoute(state, to) {
  const lane = findLane(state.location, to);
  if (!lane) return { ok: false, error: 'no-lane', message: `No charted lane to ${SITES[to].name}.` };
  if (!state.unlocked[laneKey(lane.a, lane.b)]) {
    return { ok: false, error: 'locked', message: `${SITES[to].name} is not reached by any open lane yet.` };
  }
  const ret = estimateReturn(state.unlocked, to);
  return {
    ok: true,
    lane,
    fuel: lane.fuel,
    time: lane.time,
    fuelLeft: state.fuel - lane.fuel,
    timeLeft: state.timeLeft - lane.time,
    affordable: state.fuel >= lane.fuel && state.timeLeft - lane.time >= 1,
    returnRoute: ret,
    returnUnknown: ret === null,
  };
}

// Open every lane a scan at `siteId` reveals. Returns the newly opened lanes.
export function unlockLane(state, siteId) {
  const opened = [];
  for (const lane of LANES) {
    if (lane.unlock === siteId && !state.unlocked[laneKey(lane.a, lane.b)]) {
      state.unlocked[laneKey(lane.a, lane.b)] = true;
      opened.push(lane);
    }
  }
  return opened;
}

// Every lane that is charted but still closed, for dotted rendering.
export function closedKnownLanes(state) {
  return LANES.filter((l) => !state.unlocked[laneKey(l.a, l.b)]);
}
