import * as OBC from "@thatopen/components";
import type { Viewer } from "../../core/viewer";
import { getModelUnits, METRIC_UNITS, type ModelUnits } from "../../core/units";
import { extractItemQuantities, itemTypeName, type QuantityRow } from "./extract";
import { aggregateRows, countMissing, type QuantityGroup } from "./aggregate";

export interface QuantityReport {
  groups: QuantityGroup[];
  missing: number;
  units: ModelUnits;
  modelName: string;
}

const BATCH = 200;

/** Categories of items that have geometry, i.e. physical building elements. */
export async function physicalCategories(model: {
  getItemsWithGeometryCategories(): Promise<(string | null)[]>;
}): Promise<string[]> {
  const categories = await model.getItemsWithGeometryCategories();
  return [...new Set(categories.filter((c): c is string => !!c))].sort();
}

export async function collectQuantities(
  viewer: Viewer,
): Promise<QuantityReport> {
  const fragments = viewer.components.get(OBC.FragmentsManager);
  const rows: QuantityRow[] = [];
  let units = METRIC_UNITS;
  let modelName = "quantities";

  for (const [modelId, model] of fragments.list) {
    units = getModelUnits(modelId);
    modelName = modelId;
    // Only physical elements (things with geometry): the full category list
    // also contains property sets, quantities, units, relations, types…
    const byCategory = await model.getItemsOfCategories(
      (await physicalCategories(model)).map(
        (c) => new RegExp(`^${c}$`),
      ),
    );
    for (const [category, localIds] of Object.entries(byCategory)) {
      if (localIds.length === 0) continue;
      for (let i = 0; i < localIds.length; i += BATCH) {
        const batch = localIds.slice(i, i + BATCH);
        const items = await model.getItemsData(batch, {
          attributesDefault: false,
          attributes: ["Name", "ObjectType", "AreaValue", "VolumeValue"],
          relations: {
            IsDefinedBy: { attributes: true, relations: true },
          },
          relationsDefault: { attributes: false, relations: false },
        });
        for (const item of items) {
          const { area, volume } = extractItemQuantities(item);
          rows.push({
            category,
            type: itemTypeName(item),
            area,
            volume,
          });
        }
      }
    }
  }

  return {
    groups: aggregateRows(rows),
    missing: countMissing(rows),
    units,
    modelName,
  };
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
