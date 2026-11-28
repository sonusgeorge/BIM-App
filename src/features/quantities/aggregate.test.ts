import { describe, expect, it } from "vitest";
import { aggregateRows, countMissing } from "./aggregate";
import type { QuantityRow } from "./extract";

const rows: QuantityRow[] = [
  { category: "IFCWALL", type: "Generic - 8\"", area: 10, volume: 2 },
  { category: "IFCWALL", type: "Generic - 8\"", area: 5, volume: null },
  { category: "IFCWALL", type: "Curtain", area: null, volume: null },
  { category: "IFCDOOR", type: "Single-Flush", area: null, volume: null },
];

describe("aggregateRows", () => {
  it("groups by category then type, sorted", () => {
    const groups = aggregateRows(rows);
    expect(groups.map((g) => `${g.category}/${g.type}`)).toEqual([
      "IFCDOOR/Single-Flush",
      "IFCWALL/Curtain",
      'IFCWALL/Generic - 8"',
    ]);
  });

  it("counts items and sums available values", () => {
    const wall = aggregateRows(rows).find((g) => g.type === 'Generic - 8"')!;
    expect(wall.count).toBe(2);
    expect(wall.area).toBe(15);
    expect(wall.volume).toBe(2);
  });

  it("uses null when no item in the group has a value", () => {
    const curtain = aggregateRows(rows).find((g) => g.type === "Curtain")!;
    expect(curtain.area).toBeNull();
    expect(curtain.volume).toBeNull();
  });
});

describe("countMissing", () => {
  it("counts rows with neither area nor volume", () => {
    expect(countMissing(rows)).toBe(2);
  });
});
