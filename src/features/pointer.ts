import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import type { Studio } from "../studio";

/**
 * Click to select while the studio picture is showing. The library's own
 * picker tests the original geometry, which stays put when floors are lifted.
 */
export function setupPicking(viewer: Viewer, studio: Studio, blocked: () => boolean) {
  const canvas = viewer.world.renderer!.three.domElement;
  const highlighter = viewer.components.get(OBF.Highlighter);
  let from: PointerEvent | null = null;
  canvas.addEventListener("pointerdown", (e) => (from = e.isPrimary && !e.button ? e : null));
  canvas.addEventListener("pointerup", (e) => {
    const start = from;
    from = null;
    if (!start || !studio.on || blocked()) return;
    if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 4) return;
    const hit = studio.pick(e.clientX, e.clientY);
    const map: Record<string, Set<number>> = {};
    if (e.ctrlKey)
      for (const [id, ids] of Object.entries(highlighter.selection.select ?? {}))
        map[id] = new Set(ids);
    if (hit) {
      map[hit.model] ??= new Set();
      if (!map[hit.model].delete(hit.id)) map[hit.model].add(hit.id);
      if (!map[hit.model].size) delete map[hit.model];
    } else if (e.ctrlKey) return;
    if (Object.keys(map).length) void highlighter.highlightByID("select", map, true, false);
    else void highlighter.clear("select");
  });
}
