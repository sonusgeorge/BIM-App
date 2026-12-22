import { describe, expect, it } from "vitest";
import { bandOf, buildOrder, floorBands, type Placed } from "./schedule";

const item = (category: string, level: string, y: number, x = 0): Placed => ({
  category,
  level,
  y,
  x,
  z: 0,
});

describe("floorBands", () => {
  it("merges storeys at the same height and keeps the order from the ground up", () => {
    const bands = floorBands([
      item("IFCWALL", "L2", 4),
      item("IFCWALL", "L1 - Block B", 0.3),
      item("IFCWALL", "L1 - Block A", 0),
      item("IFCWALL", "L1 - Block A", 0.1),
      item("IFCWALL", "Basement", -4),
    ]);
    expect(bands.map((b) => b.names)).toEqual([
      ["Basement"],
      ["L1 - Block A", "L1 - Block B"],
      ["L2"],
    ]);
  });
  it("does not chain many half-levels into one floor", () => {
    const bands = floorBands([0, 1.5, 3, 4.5].map((y, i) => item("IFCSLAB", "S" + i, y)));
    expect(bands).toHaveLength(2);
  });
  it("copes with a model without storeys", () => {
    const bands = floorBands([item("IFCWALL", "Unassigned", 2)]);
    expect(bands).toHaveLength(1);
    expect(bandOf(item("IFCWALL", "Unassigned", 2), bands)).toBe(0);
  });
  it("places unassigned elements by height", () => {
    const bands = floorBands([item("IFCSLAB", "A", 0), item("IFCSLAB", "B", 4)]);
    expect(bandOf(item("IFCDOOR", "Unassigned", 4.2), bands)).toBe(1);
  });
});

describe("buildOrder", () => {
  it("goes floor by floor, structure before finishes", () => {
    const items = [
      item("IFCFURNITURE", "A", 0),
      item("IFCWALL", "B", 4),
      item("IFCWALL", "A", 0),
      item("IFCSLAB", "A", 0),
    ];
    const starts = buildOrder(items, [0, 1, 0, 0]);
    const order = [0, 1, 2, 3].sort((a, b) => starts[a] - starts[b]);
    expect(order).toEqual([3, 2, 0, 1]);
    expect(Math.max(...starts)).toBeLessThan(1);
    expect(Math.min(...starts)).toBe(0);
  });
});
