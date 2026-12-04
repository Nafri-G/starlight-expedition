// Umbra Telegraph — the expedition log: ordered, pinned, plain.
// Every entry names what was found AND what it changed, so the log is
// the player's memory of the route, not a trophy list.

export function recordDiscovery(log, entry) {
  const row = {
    n: log.length + 1,
    elapsed: entry.elapsed,
    site: entry.site,
    title: entry.title,
    text: entry.text,
    effect: entry.effect,
  };
  log.push(row);
  return row;
}

export function recordNote(log, elapsed, title, text) {
  const row = { n: log.length + 1, elapsed, site: null, title, text, effect: '' };
  log.push(row);
  return row;
}

// The latest finding stays pinned until the next find replaces it.
export function latestFinding(log) {
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].site) return log[i];
  }
  return null;
}

export function sealCount(seals) {
  let n = 0;
  if (seals.first) n++;
  if (seals.B) n++;
  if (seals.T) n++;
  return n;
}
