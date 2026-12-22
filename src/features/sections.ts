import * as THREE from "three";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import type { Tool } from "./tools";

export interface SectionsApi extends Tool {
  clearAll(): void;
}

export function setupSections(viewer: Viewer, viewport: HTMLElement): SectionsApi {
  const { components, world } = viewer;

  const clipper = components.get(OBC.Clipper);
  clipper.enabled = false;
  // A quiet sheet: the building is the picture, not the cutting plane.
  clipper.material.color.set(0x255de9);
  clipper.material.opacity = 0.07;

  // Fill open faces at the cut so thin walls read clearly in plan.
  const styler = components.get(OBF.ClipStyler);
  styler.world = world;
  styler.styles.set("cut", {
    fillsMaterial: new THREE.MeshBasicMaterial({ color: 0x19283c, side: THREE.DoubleSide }),
  });
  clipper.list.onItemSet.add(({ key }) => {
    const edges = styler.createFromClipping(key, {
      world,
      id: key,
      items: { all: { style: "cut" } },
    });
    void edges.update();
  });

  viewport.addEventListener("dblclick", () => {
    if (clipper.enabled) void clipper.create(world);
  });
  window.addEventListener("keydown", (event) => {
    if (
      (event.target as Element).closest("input,textarea,select") ||
      document.querySelector("dialog[open]")
    )
      return;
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
