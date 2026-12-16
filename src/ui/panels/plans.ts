import * as THREE from "three";
import type { Viewer } from "../../core/viewer";
import type { FloorPlansApi } from "../../features/floorplans";
import { button, el } from "../icons";
import { run } from "../status";

export function setupViews(
  plans: HTMLElement,
  saved: HTMLElement,
  api: FloorPlansApi,
  viewer: Viewer,
) {
  function render() {
    plans.replaceChildren(el("div", "sub", "Floor plans"));
    if (!api.views.list.size) plans.append(el("p", "muted", "No storey plans available."));
    for (const id of api.views.list.keys()) {
      const b = button("blueprint", id, () => api.open(id), id);
      b.setAttribute("aria-pressed", String(api.activeId === id));
      plans.append(b);
    }
    if (api.activeId)
      plans.append(button("arrow-left", "Exit plan", () => api.exit(), "Back to 3D"));
    add.disabled = !!api.activeId;
  }
  const list = el("div");
  let count = 0;
  const add = button(
    "bookmark-simple",
    "Save current view",
    () => {
      const { controls, projection } = viewer.world.camera;
      const pos = controls.getPosition(new THREE.Vector3());
      const target = controls.getTarget(new THREE.Vector3());
      const mode = projection.current;
      const zoom = viewer.world.camera.three.zoom;
      const row = el("div", "saved");
      const name = "View " + ++count;
      const open = button(
        "cube",
        name,
        () =>
          run(
            (async () => {
              api.exit();
              await projection.set(mode);
              if (mode === "Orthographic") await controls.zoomTo(zoom, false);
              await controls.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, true);
            })(),
          ),
        name,
      );
      row.append(
        open,
        button("trash", "Delete " + name, () => row.remove()),
      );
      list.append(row);
    },
    "Save current view",
  );
  saved.append(
    add,
    list,
    el(
      "p",
      "muted",
      "Save 3D camera positions for this session. Visibility and section cuts stay as they are.",
    ),
  );
  api.onChanged.add(render);
  render();
  return () => {
    list.replaceChildren();
    count = 0;
  };
}
