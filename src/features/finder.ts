import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import { buildFinderQueries } from "./finder-query";
import { physicalCategories } from "./quantities";

export interface FinderApi {
  run(
    text: string,
    category: string | null,
    storey: string | null,
  ): Promise<number>;
  isolate(): Promise<void>;
  clear(): Promise<void>;
  getCategories(): Promise<string[]>;
  getStoreys(): Promise<string[]>;
}

function countItems(map: OBC.ModelIdMap): number {
  let count = 0;
  for (const ids of Object.values(map)) {
    // ModelIdMap values are Sets in v3; tolerate arrays defensively.
    const bag = ids as unknown as { size?: number; length?: number };
    count += bag.size ?? bag.length ?? 0;
  }
  return count;
}

export function setupFinder(viewer: Viewer): FinderApi {
  const { components } = viewer;
  const fragments = components.get(OBC.FragmentsManager);
  const finder = components.get(OBC.ItemsFinder);
  const hider = components.get(OBC.Hider);
  const highlighter = components.get(OBF.Highlighter);

  let lastResult: OBC.ModelIdMap = {};

  return {
    run: async (text, category, storey) => {
      const queries = buildFinderQueries(text, category, storey);
      if (queries.length === 0) {
        lastResult = {};
        await highlighter.clear("select");
        return 0;
      }
      lastResult = await finder.getItems(queries);
      await highlighter.highlightByID("select", lastResult, true, false);
      return countItems(lastResult);
    },
    isolate: async () => {
      if (countItems(lastResult) === 0) return;
      await hider.isolate(lastResult);
    },
    clear: async () => {
      lastResult = {};
      await highlighter.clear("select");
      await hider.set(true);
    },
    getCategories: async () => {
      const all = new Set<string>();
      // Physical elements only (not property sets, units, relations…).
      for (const [, model] of fragments.list) {
        for (const category of await physicalCategories(model)) all.add(category);
      }
      return [...all].sort();
    },
    getStoreys: async () => {
      const names = new Set<string>();
      for (const [, model] of fragments.list) {
        const storeys = await model.getItemsOfCategories([
          /^IFCBUILDINGSTOREY$/,
        ]);
        const localIds = Object.values(storeys).flat();
        if (localIds.length === 0) continue;
        const items = await model.getItemsData(localIds, {
          attributesDefault: false,
          attributes: ["Name"],
        });
        for (const item of items) {
          const name = (item.Name as { value?: unknown } | undefined)?.value;
          if (typeof name === "string") names.add(name);
        }
      }
      return [...names].sort();
    },
  };
}
