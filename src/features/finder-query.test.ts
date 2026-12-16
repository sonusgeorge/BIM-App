import { describe, expect, it } from "vitest";
import { matchesPart } from "./finder-query";
import { levelIndex } from "./catalog";
const door = {
  id: 82,
  name: "D1 (90+30)",
  category: "IFCDOOR",
  level: "Level 2",
  type: "Fire door",
};
describe("element filters", () => {
  it("treats regex syntax as literal text", () =>
    expect(matchesPart(door, "(90+30)", "", "")).toBe(true));
  it("accepts a blank search", () => expect(matchesPart(door, "   ", "", "")).toBe(true));
  it("requires exact categories", () =>
    expect(matchesPart(door, "", "IFCDOORSTYLE", "")).toBe(false));
  it("matches type and name without case sensitivity", () => {
    expect(matchesPart(door, "  FIRE ", "", "")).toBe(true);
    expect(matchesPart(door, "d1", "", "")).toBe(true);
  });
  it("uses an exact storey", () => expect(matchesPart(door, "", "", "Level 20")).toBe(false));
  it("combines text, storey and category", () => {
    expect(matchesPart(door, "fire", "IFCDOOR", "Level 2")).toBe(true);
    expect(matchesPart(door, "fire", "IFCDOOR", "Level 1")).toBe(false);
  });
  it("allows a display label and a local ID", () => {
    expect(matchesPart(door, "doors", "", "")).toBe(true);
    expect(matchesPart(door, "#82", "", "")).toBe(true);
  });
});
describe("spatial tree", () => {
  it("assigns elements to ID nodes nested below an IFC category", () => {
    const index = levelIndex({
      category: "IFCBUILDINGSTOREY",
      localId: null,
      children: [
        {
          category: null,
          localId: 7,
          children: [
            { category: "IFCDOOR", localId: null, children: [{ category: null, localId: 60 }] },
          ],
        },
        { category: null, localId: 8, children: [{ category: "IFCWINDOW", localId: 61 }] },
      ],
    });
    expect(index.get(60)).toBe(7);
    expect(index.get(61)).toBe(8);
  });
  it("retains direct storey IDs and leaves unassigned elements out", () => {
    const index = levelIndex({
      category: "IFCBUILDING",
      localId: 1,
      children: [
        {
          category: "IFCBUILDINGSTOREY",
          localId: 2,
          children: [{ category: "IFCWALL", localId: 5 }],
        },
        { category: "IFCSITE", localId: 6 },
      ],
    });
    expect(index.get(5)).toBe(2);
    expect(index.has(6)).toBe(false);
  });
});
