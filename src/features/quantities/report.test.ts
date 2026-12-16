import { describe, it, expect, vi } from "vitest";
import { collectQuantities } from "./index";
import type { Catalog } from "../catalog";
import { extractItemQuantities } from "./extract";
import { toCsv } from "./csv";
import { METRIC_UNITS } from "../../core/units";

const part = { category: "IFCWALL", type: "Basic", name: "Wall", level: "G" };
const data = (quantityIds: number[]): Catalog =>
  ({
    model: {
      getItemsOfCategories: async () => ({ IFCELEMENTQUANTITY: quantityIds }),
      getItemsData: vi.fn(async () => [
        {
          DefinesOccurrence: [{ _localId: { value: 1 } }],
          Quantities: [{ Name: { value: "NetArea" }, AreaValue: { value: 20 } }],
        },
        {
          PropertyDefinitionOf: [{ _localId: { value: 2 } }],
          Quantities: [{ Name: { value: "NetVolume" }, VolumeValue: { value: 6 } }],
        },
      ]),
    },
    parts: [1, 2, 3].map((id) => ({ ...part, id })),
  }) as unknown as Catalog;
const collect = (catalog: Catalog) =>
  collectQuantities(catalog, new AbortController().signal, () => {});
describe("quantity reports", () => {
  it("distinguishes partial totals and traces the missing part", async () => {
    const result = await collect(data([11, 12]));
    expect(result.groups[0]).toMatchObject({ count: 3, areas: 1, volumes: 1, area: 20, volume: 6 });
    expect(result.missingParts.map((p) => p.id)).toEqual([3]);
  });
  it("does not ask Fragments for an empty ID list (which fetches everything)", async () => {
    const catalog = data([]);
    expect((await collect(catalog)).missing).toBe(3);
    expect(catalog.model.getItemsData).not.toHaveBeenCalled();
  });
  it("stops before a batch when the model changes", async () => {
    const catalog = data([1]);
    await expect(collectQuantities(catalog, AbortSignal.abort(), () => {})).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(catalog.model.getItemsData).not.toHaveBeenCalled();
  });
  it("does not borrow areas across shared parameter sets", () => {
    expect(
      extractItemQuantities({
        IsDefinedBy: [{ DefinesOccurrence: [{ AreaValue: { value: 10 } }] }],
      }).area,
    ).toBeNull();
  });
  it("escapes spreadsheet formula prefixes on exported model data", () => {
    const csv = toCsv(
      [{ category: "IFC", type: " =1+2", count: 3, area: null, volume: null }],
      METRIC_UNITS,
    );
    expect(csv).toContain("IFC,' =1+2,3,,");
  });
});
