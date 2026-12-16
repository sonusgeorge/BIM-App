import type { FragmentsModel, ItemData, SpatialTreeItem } from "@thatopen/fragments";
import { itemTypeName } from "./quantities/extract";

export interface Part {
  id: number;
  category: string;
  name: string;
  type: string;
  level: string;
}
export interface Catalog {
  model: FragmentsModel;
  parts: Part[];
  byId: Map<number, Part>;
  levels: Map<string, Part[]>;
  categories: Map<string, Part[]>;
  sample: boolean;
  size?: number;
}

export function attr(data: ItemData, key: string) {
  const field = data[key];
  return field && !Array.isArray(field) ? String(field.value ?? "") : "";
}
export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(row);
  }
  return map;
}

export function levelIndex(tree: SpatialTreeItem) {
  const levels = new Map<number, number>();
  function visit(node: SpatialTreeItem, level?: number, parent?: string | null) {
    // Fragments often alternates a category-only node with an ID-only node.
    if ((node.category ?? parent) === "IFCBUILDINGSTOREY" && node.localId != null)
      level = node.localId;
    if (level != null && node.localId != null) levels.set(node.localId, level);
    node.children?.forEach((child) => visit(child, level, node.category));
  }
  visit(tree);
  return levels;
}

export async function catalog(
  model: FragmentsModel,
  sample = false,
  size?: number,
): Promise<Catalog> {
  const [tree, ids] = await Promise.all([
    model.getSpatialStructure(),
    model.getItemsIdsWithGeometry(),
  ]);
  const levels = levelIndex(tree);
  const levelNames = new Map<number, string>();
  const levelIds = [...new Set(levels.values())];
  if (levelIds.length) {
    const data = await model.getItemsData(levelIds, {
      attributesDefault: false,
      attributes: ["Name"],
    });
    data.forEach((item, i) =>
      levelNames.set(levelIds[i], attr(item, "Name") || "Storey " + levelIds[i]),
    );
  }
  const parts: Part[] = [];
  for (let i = 0; i < ids.length; i += 1500) {
    const slice = ids.slice(i, i + 1500);
    const rows = await model.getItemsData(slice, {
      attributesDefault: false,
      attributes: ["Name", "ObjectType", "_category", "_localId"],
      relationsDefault: { attributes: false, relations: false },
    });
    rows.forEach((data, j) => {
      const id = Number(attr(data, "_localId")) || slice[j];
      const category = attr(data, "_category") || "Other";
      parts.push({
        id,
        category,
        name: attr(data, "Name") || category + " #" + id,
        type: itemTypeName(data),
        level: levelNames.get(levels.get(id)!) || "Unassigned",
      });
    });
  }
  return {
    model,
    parts,
    sample,
    size,
    byId: new Map(parts.map((p) => [p.id, p])),
    levels: orderedLevels(parts, [...levelNames.values()]),
    categories: groupBy(parts, (p) => p.category),
  };
}

function orderedLevels(parts: Part[], names: string[]) {
  const grouped = groupBy(parts, (p) => p.level);
  const order = [...new Set([...names, ...grouped.keys()])];
  return new Map(order.filter((k) => grouped.has(k)).map((k) => [k, grouped.get(k)!]));
}

export { categoryName, matchesPart } from "./finder-query";
