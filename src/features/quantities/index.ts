import type { ItemData } from "@thatopen/fragments";
import { attr, type Catalog, type Part } from "../catalog";
import { extractItemQuantities, type QuantityRow } from "./extract";
import { aggregateRows, countMissing, type QuantityGroup } from "./aggregate";

export interface ReportGroup extends QuantityGroup {
  parts: Part[];
  areas: number;
  volumes: number;
}
export interface QuantityReport {
  rows: Row[];
  groups: ReportGroup[];
  missing: number;
  missingParts: Part[];
}
type Row = QuantityRow & { part: Part };

export function reportFor(rows: Row[]): QuantityReport {
  const grouped = aggregateRows(rows);
  const lookup = new Map<string, ReportGroup>();
  const key = (g: QuantityGroup | QuantityRow) => JSON.stringify([g.category, g.type]);
  for (const g of grouped) lookup.set(key(g), { ...g, parts: [], areas: 0, volumes: 0 });
  for (const row of rows) {
    const group = lookup.get(key(row))!;
    group.parts.push(row.part);
    if (row.area !== null) group.areas++;
    if (row.volume !== null) group.volumes++;
  }
  return {
    rows,
    groups: [...lookup.values()],
    missing: countMissing(rows),
    missingParts: rows.filter((r) => r.area === null && r.volume === null).map((r) => r.part),
  };
}

// Never combine raw quantities across models. A report belongs to a single
// file and its own area/volume declarations, even in a federated view.
export async function collectQuantities(
  data: Catalog,
  signal: AbortSignal,
  onProgress: (p: number) => void,
) {
  // Start at the quantity sets. Expanding IsDefinedBy for every product also
  // deserializes all Revit parameters and can follow links to sibling products.
  const result = await data.model.getItemsOfCategories([/^IFCELEMENTQUANTITY$/]);
  const ids = result.IFCELEMENTQUANTITY ?? [];
  const sets = new Map<number, ItemData[]>();
  const batch = 350;
  const direct = { attributes: true, relations: false };
  for (let i = 0; i < ids.length; i += batch) {
    signal.throwIfAborted();
    const items = await data.model.getItemsData(ids.slice(i, i + batch), {
      attributesDefault: false,
      attributes: ["Name", "AreaValue", "VolumeValue"],
      relations: {
        Quantities: direct,
        HasQuantities: direct,
        DefinesOccurrence: direct,
        PropertyDefinitionOf: direct,
      },
      relationsDefault: { attributes: false, relations: false },
    });
    signal.throwIfAborted();
    for (const item of items) {
      const owners = item.DefinesOccurrence ?? item.PropertyDefinitionOf;
      if (!Array.isArray(owners)) continue;
      for (const owner of owners) {
        const id = Number(attr(owner, "_localId"));
        if (!sets.has(id)) sets.set(id, []);
        sets.get(id)!.push(item);
      }
    }
    onProgress(Math.min(1, (i + batch) / ids.length));
  }
  return reportFor(
    data.parts.map((part) => ({
      part,
      category: part.category,
      type: part.type,
      ...extractItemQuantities(sets.get(part.id)),
    })),
  );
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 3000);
}
