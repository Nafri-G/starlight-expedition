// Umbra Telegraph — the tug's flight: burn, coast, brake, dock.
// A flight is pure interpolation between two anchors over TRAVEL_MS:
// the ship accelerates out, coasts, and brakes in. The wake trails
// behind the ship and fades as it settles on the anchor.

import { TRAVEL_MS } from './config.js';

export function beginBurn(from, to, nowMs) {
  return {
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
    start: nowMs,
    duration: TRAVEL_MS,
    done: false,
  };
}

// Ease: quick acceleration, long coast, firm brake. Returns the ship
// position and a 0..1 thrust value (1 while burning, 0 while docked).
export function advanceFlight(flight, nowMs) {
  const t = Math.min(1, Math.max(0, (nowMs - flight.start) / flight.duration));
  const eased = t < 0.18 ? (t / 0.18) * (t / 0.18) * 0.18 : t < 0.82 ? t : 1 - ((1 - t) / 0.18) * ((1 - t) / 0.18) * 0.18;
  const x = flight.from.x + (flight.to.x - flight.from.x) * eased;
  const y = flight.from.y + (flight.to.y - flight.from.y) * eased;
  const thrust = t < 0.18 ? 1 : t < 0.82 ? 0.35 : t < 1 ? 0.7 : 0;
  return { x, y, t, thrust, done: t >= 1 };
}

// Wake points trailing the ship along its line, newest first.
// `trail` is the caller's rolling list of past positions.
export function advanceWake(trail, pos, moving) {
  trail.unshift({ x: pos.x, y: pos.y });
  if (trail.length > 14) trail.length = 14;
  if (!moving) trail.length = Math.max(0, trail.length - 2);
  return trail;
}

// Heading angle of the flight line, for drawing the tug nose-first.
export function flightAngle(flight) {
  return Math.atan2(flight.to.y - flight.from.y, flight.to.x - flight.from.x);
}
