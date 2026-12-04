// Umbra Telegraph — eclipse scans: windows, waits and findings.
// A scan succeeds only when begun inside the site's shadow window.
// Phase is mission seconds elapsed since launch, wrapped by the site's
// cycle. A and C are always open so the first find is never gated.

import { SCAN_FUEL, SCAN_TIME } from './config.js';

// cycle seconds, window [start, end] inclusive inside the cycle.
// null cycle means always open.
export const SCAN_WINDOWS = {
  H: null,
  A: null,
  C: null,
  B: { cycle: 16, start: 4, end: 9 },
  D: { cycle: 12, start: 0, end: 5 },
  T: { cycle: 20, start: 2, end: 7 },
};

export function getScanWindow(siteId, elapsed) {
  const win = SCAN_WINDOWS[siteId];
  if (!win) return { open: true, always: true, phase: elapsed, cycle: null, opensIn: 0, closesIn: null };
  const phase = ((elapsed % win.cycle) + win.cycle) % win.cycle;
  if (phase >= win.start && phase <= win.end) {
    return { open: true, always: false, phase, cycle: win.cycle, opensIn: 0, closesIn: win.end - phase };
  }
  const opensIn = phase < win.start ? win.start - phase : win.cycle - phase + win.start;
  return { open: false, always: false, phase, cycle: win.cycle, opensIn, closesIn: null };
}

// Validate a scan before anything is spent. Returns the cost when the
// scan may begin, or an error reason when it must not.
export function beginScan(siteId, state) {
  if (siteId === 'H') return { ok: false, error: 'harbor', message: 'Harbor is the transmitter — nothing to scan here.' };
  if (state.scanned[siteId]) return { ok: false, error: 'repeat', message: `${siteId} is already recorded — no second scan.` };
  const win = getScanWindow(siteId, state.elapsed);
  if (!win.open) {
    return { ok: false, error: 'closed', message: `Shadow closed — opens in ${win.opensIn}s. Press W to wait for it.`, opensIn: win.opensIn };
  }
  if (state.fuel < SCAN_FUEL) return { ok: false, error: 'fuel', message: 'Not enough fuel to run the sensor.' };
  if (state.timeLeft - SCAN_TIME < 1) return { ok: false, error: 'time', message: 'Scanning would leave no time to transmit. Keep 1s in reserve.' };
  return { ok: true, fuel: SCAN_FUEL, time: SCAN_TIME };
}

// What a scan at each site finds: the seal it carries, the lanes it
// opens, the fuel it grants, and the log line that explains the effect.
export function scanFindings(siteId) {
  switch (siteId) {
    case 'A':
      return {
        title: 'Crossing angle',
        text: 'Milkglass: the pilot scratched a crossing angle on the pale moon.',
        effect: 'A–B lane open — listen for a double pulse at Sable.',
        seal: 'first',
        opens: ['A-B'],
        fuelGrant: 0,
      };
    case 'C':
      return {
        title: 'Burned schedule',
        text: 'Kiln: a burned emergency schedule, still legible on the copper world.',
        effect: 'C–B lane open — a longer, fuel-cheaper way in.',
        seal: 'first',
        opens: ['B-C'],
        fuelGrant: 0,
      };
    case 'B':
      return {
        title: 'Double pulse',
        text: 'Sable: the pilot delayed departure to wait for a second ship.',
        effect: 'Far Umbra opened — B–T lane open, B–D revealed.',
        seal: 'B',
        opens: ['B-T', 'B-D'],
        fuelGrant: 0,
      };
    case 'D':
      return {
        title: 'Reserve-cell pod',
        text: 'Lantern: a reserve-cell pod and the second ship’s manifest.',
        effect: '+10 Fuel (once) — D–T lane open.',
        seal: null,
        opens: ['D-T'],
        fuelGrant: 10,
      };
    case 'T':
      return {
        title: 'Both ships made it',
        text: 'Far Umbra: both ships made it through — their route is engraved in the final signal.',
        effect: 'T–H return shortcut open — the evidence set is complete.',
        seal: 'T',
        opens: ['H-T'],
        fuelGrant: 0,
      };
    default:
      return null;
  }
}
