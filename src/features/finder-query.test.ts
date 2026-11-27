import { describe, expect, it } from "vitest";
import { buildFinderQueries, escapeRegExp } from "./finder-query";

describe("escapeRegExp", () => {
  it("escapes regex metacharacters", () => {
    expect(escapeRegExp("W1 (200x90)")).toBe("W1 \\(200x90\\)");
  });
});

describe("buildFinderQueries", () => {
  it("returns no queries when everything is empty", () => {
    expect(buildFinderQueries("", null, null)).toEqual([]);
    expect(buildFinderQueries("   ", null, null)).toEqual([]);
  });

  it("builds an exact category query", () => {
    const [q] = buildFinderQueries("", "IFCDOOR", null);
    expect(q.categories).toHaveLength(1);
    expect(q.categories![0].test("IFCDOOR")).toBe(true);
    expect(q.categories![0].test("IFCDOORSTYLE")).toBe(false);
  });

  it("builds a case-insensitive name query from text", () => {
    const [q] = buildFinderQueries("plywood", null, null);
    const nameQuery = q.attributes!.queries[0];
    expect(nameQuery.name.test("Name")).toBe(true);
    expect((nameQuery.value as RegExp).test("Wall PLYWOOD panel")).toBe(true);
  });

  it("builds a storey relation query", () => {
    const [q] = buildFinderQueries("", null, "Level 2");
    expect(q.relation).toBeDefined();
    expect(q.relation!.name).toBe("ContainedInStructure");
    const storeyName = q.relation!.query!.attributes!.queries[0];
    expect((storeyName.value as RegExp).test("Level 2")).toBe(true);
    expect((storeyName.value as RegExp).test("Level 20")).toBe(false);
  });

  it("combines all three filters into one query (AND)", () => {
    const [q] = buildFinderQueries("fire", "IFCDOOR", "Level 2");
    expect(q.categories).toBeDefined();
    expect(q.attributes).toBeDefined();
    expect(q.relation).toBeDefined();
  });
});
