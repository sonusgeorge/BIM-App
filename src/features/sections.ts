import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import type { Tool } from "./tools";

export interface SectionsApi extends Tool {
  clearAll(): void;
}

export function setupSections(
  viewer: Viewer,
  viewport: HTMLElement,
): SectionsApi {
  const { components, world } = viewer;

  const clipper = components.get(OBC.Clipper);
  clipper.enabled = false;

  // Outline edges on the cut faces (technical-drawing look).
  const styler = components.get(OBF.ClipStyler);
  styler.world = world;
  clipper.list.onItemSet.add(({ key }) => {
    styler.createFromClipping(key, { world });
  });

  viewport.addEventListener("dblclick", () => {
    if (clipper.enabled) void clipper.create(world);
  });
  window.addEventListener("keydown", (event) => {
    if (clipper.enabled && event.key === "Delete") void clipper.delete(world);
  });

  return {
    activate: () => {
      clipper.enabled = true;
    },
    deactivate: () => {
      clipper.enabled = false;
    },
    clearAll: () => {
      clipper.deleteAll();
    },
  };
}
