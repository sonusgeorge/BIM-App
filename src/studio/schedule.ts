/**
 * Turns a plain element list into a believable construction sequence, and
 * groups storeys that sit at the same height. Pure functions.
 */
export interface Placed {
  category: string;
  level: string;
  /** Lowest point of the element, metres. */
  y: number;
  /** Horizontal centre, metres. */
  x: number;
  z: number;
}

const trades: string[][] = [
  ["IFCSITE", "IFCFOOTING", "IFCPILE"],
  ["IFCSLAB", "IFCRAMP", "IFCRAMPFLIGHT"],
  ["IFCCOLUMN"],
  ["IFCBEAM"],
  ["IFCSTAIR", "IFCSTAIRFLIGHT", "IFCTRANSPORTELEMENT"],
  ["IFCWALL", "IFCWALLSTANDARDCASE", "IFCCURTAINWALL"],
  ["IFCMEMBER", "IFCPLATE"],
  ["IFCROOF"],
  ["IFCWINDOW", "IFCDOOR"],
  ["IFCFLOWSEGMENT", "IFCFLOWFITTING", "IFCDUCTSEGMENT", "IFCPIPESEGMENT", "IFCFLOWTERMINAL"],
  ["IFCCOVERING"],
  ["IFCRAILING"],
  ["IFCBUILDINGELEMENTPROXY"],
  ["IFCFURNISHINGELEMENT", "IFCFURNITURE"],
];
const tradeOf = new Map(trades.flatMap((names, i) => names.map((n) => [n, i] as const)));

export interface Band {
  /** Storey names that share this height. */
  names: string[];
  y: number;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};

/**
 * Groups storeys into physical floors. Real projects have several "levels" at
 * one height (one per block, plus parapets), which should lift together.
 */
export function floorBands(items: Placed[], tolerance = 1.8): Band[] {
  const byLevel = new Map<string, number[]>();
  for (const p of items) {
    if (p.level === "Unassigned" || !Number.isFinite(p.y)) continue;
    if (!byLevel.has(p.level)) byLevel.set(p.level, []);
    byLevel.get(p.level)!.push(p.y);
  }
  const levels = [...byLevel]
    .map(([name, ys]) => ({ name, y: median(ys), count: ys.length }))
    .sort((a, b) => a.y - b.y);
  const bands: (Band & { top: number })[] = [];
  for (const { name, y } of levels) {
    const last = bands[bands.length - 1];
    if (last && y - last.y <= tolerance) last.names.push(name);
    else bands.push({ names: [name], y, top: y });
  }
  if (!bands.length) bands.push({ names: [], y: 0, top: 0 });
  // The best-known storey leads, so labels say "L1" rather than "Parapet".
  const size = new Map(levels.map((l) => [l.name, l.count]));
  return bands.map(({ names, y }) => ({
    y,
    names: names.sort((a, b) => size.get(b)! - size.get(a)!),
  }));
}

export function bandOf(item: Placed, bands: Band[]) {
  const named = bands.findIndex((b) => b.names.includes(item.level));
  if (named >= 0) return named;
  let found = 0;
  bands.forEach((b, i) => {
    if (item.y >= b.y - 0.5) found = i;
  });
  return found;
}

/**
 * Start time (0 to 1) of every element: floor by floor, and within a floor by
 * trade, sweeping across the plan. Busy floors get more time, but only by the
 * square root of their size, so one crowded storey cannot stall the replay.
 */
export function buildOrder(items: Placed[], bands: number[]): Float32Array {
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => {
    if (!groups.has(bands[i])) groups.set(bands[i], []);
    groups.get(bands[i])!.push(i);
  });
  const order = [...groups].sort((a, b) => a[0] - b[0]);
  const total = order.reduce((sum, [, ids]) => sum + Math.sqrt(ids.length), 0) || 1;
  const starts = new Float32Array(items.length);
  let from = 0;
  for (const [, ids] of order) {
    const span = Math.sqrt(ids.length) / total;
    const trade = (i: number) => tradeOf.get(items[i].category) ?? 12;
    const sweep = (i: number) => items[i].x + items[i].z * 0.6 + items[i].y * 0.5;
    ids.sort((a, b) => trade(a) - trade(b) || sweep(a) - sweep(b));
    ids.forEach((id, n) => (starts[id] = from + (span * n) / ids.length));
    from += span;
  }
  return starts;
}
