import * as THREE from "three";
import type { Viewer } from "../core/viewer";
import type { FloorPlansApi } from "../features/floorplans";
import { bounds } from "../features/camera";
import { button, el } from "./icons";
import type { Layout } from "./layout";
import type { ModelUnits } from "../core/units";
import { formatLength } from "../core/units";

// Move a single world-space horizontal plane without rebuilding geometry.
// The displayed distance is relative to the combined model's lowest point.
export function heightSlice(
  ui: Layout,
  viewer: Viewer,
  plans: FloorPlansApi,
  units: () => ModelUnits,
  opening: () => void,
) {
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const renderer = viewer.world.renderer!;
  const panel = el("div", "slice");
  panel.hidden = true;
  const title = el("div", "inline");
  const value = el("b");
  const slide = el("input");
  slide.type = "range";
  slide.min = "0";
  slide.max = "1000";
  slide.value = "560";
  slide.ariaLabel = "Cut height above model base";
  const floors = el("select");
  floors.ariaLabel = "Cut at storey";
  const end = () => {
    if (panel.hidden) return;
    renderer.setPlane(false, plane);
    panel.hidden = true;
    toggle.setAttribute("aria-pressed", "false");
  };
  title.append(el("span", "", "Cut height"), value, button("x", "Remove cutaway", end));
  panel.append(title, slide, floors, el("small", "muted", "Measured from model base"));
  let bottom = 0,
    height = 1;
  function apply(y: number) {
    plane.constant = y;
    value.textContent = formatLength(y - bottom, units());
    slide.value = String(Math.round(((y - bottom) * 1000) / height));
    renderer.updateClippingPlanes();
  }
  slide.oninput = () => {
    floors.value = "";
    apply(bottom + (height * slide.valueAsNumber) / 1000);
  };
  floors.onchange = () => {
    if (floors.value) apply(Number(floors.value));
  };
  const toggle = button(
    "stack",
    "Horizontal cutaway",
    () => {
      if (!panel.hidden) {
        end();
        return;
      }
      const box = bounds(viewer);
      if (box.isEmpty()) return;
      opening();
      bottom = box.min.y;
      height = Math.max(0.01, box.max.y - bottom);
      floors.replaceChildren(new Option("Custom height", ""));
      for (const [name, view] of plans.views.list) {
        floors.add(new Option(name, String(view.distance)));
      }
      floors.hidden = floors.length === 1;
      panel.hidden = false;
      toggle.setAttribute("aria-pressed", "true");
      renderer.setPlane(true, plane);
      apply(bottom + (height * slide.valueAsNumber) / 1000);
    },
    "Cutaway",
  );
  ui.get(".top").append(toggle);
  ui.get("#stage").append(panel);
  plans.onChanged.add(() => {
    end();
    toggle.hidden = !!plans.activeId;
  });
  return end;
}
