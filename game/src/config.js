// Umbra Telegraph — budgets, geometry and timing constants.
// One fixed system, one fixed flight plan: H -> A/C -> B -> T -> H.
// Fuel and mission seconds are the two ledgers; every action spends from
// them once, and at least 1 mission second must remain to transmit.

export const START_FUEL = 42;
export const START_TIME = 96;
export const MAX_FUEL = 42;
export const MIN_TIME_TO_TRANSMIT = 1;

export const SCAN_FUEL = 1;
export const SCAN_TIME = 2;
export const SCAN_RADIUS = 44;

export const TRAVEL_MS = 1800;
export const SCAN_MS = 800;

export const TOW_TIME = 18;
export const TOW_FUEL = 16;
export const D_CACHE_FUEL = 10;

export const CHART_W = 860;
export const CHART_H = 384;

// Canvas-local anchors (860 x 384). Planet disks are drawn offset from
// these anchors so the docking marker and the ship stay readable.
export const NODES = {
  H: { id: 'H', name: 'Harbor', kind: 'station', x: 76, y: 192, disk: 34, dx: 0, dy: -58 },
  A: { id: 'A', name: 'Milkglass', kind: 'moon', x: 254, y: 98, disk: 36, dx: 52, dy: -34 },
  C: { id: 'C', name: 'Kiln', kind: 'rust', x: 255, y: 278, disk: 44, dx: -58, dy: 30 },
  B: { id: 'B', name: 'Sable', kind: 'ringed', x: 458, y: 150, disk: 68, dx: 0, dy: -72 },
  D: { id: 'D', name: 'Lantern', kind: 'pod', x: 617, y: 285, disk: 36, dx: 56, dy: 26 },
  T: { id: 'T', name: 'Far Umbra', kind: 'umbra', x: 746, y: 96, disk: 56, dx: -62, dy: -40 },
};

export const SITE_ORDER = ['H', 'A', 'C', 'B', 'D', 'T'];

export const COLORS = {
  cream: '#f2e8d5',
  amber: '#f0a832',
  cyan: '#57d7e8',
  ink: '#0b1020',
  panel: '#121830',
  panelEdge: '#2a3358',
  text: '#eef1f8',
  muted: '#9aa5c4',
  danger: '#ff6b5e',
  good: '#7ddc8a',
};
