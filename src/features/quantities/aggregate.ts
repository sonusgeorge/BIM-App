import type { QuantityRow } from "./extract";

export interface QuantityGroup {
  category: string;
  type: string;
  count: number;
  area: number | null;
  volume: number | null;
}

export function aggregateRows(rows: QuantityRow[]): QuantityGroup[] {
  const groups = new Map<string, QuantityGroup>();
  for (const row of rows) {
    const key = `${row.category}\u0000${row.type}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        category: row.category,
        type: row.type,
        count: 0,
        area: null,
        volume: null,
      };
      groups.set(key, group);
    }
    group.count += 1;
    if (row.area !== null) group.area = (group.area ?? 0) + row.area;
    if (row.volume !== null) group.volume = (group.volume ?? 0) + row.volume;
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.category.localeCompare(b.category) || a.type.localeCompare(b.type),
  );
}

export function countMissing(rows: QuantityRow[]): number {
  return rows.filter((r) => r.area === null && r.volume === null).length;
}
