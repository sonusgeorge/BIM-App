import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import * as THREE from "three";
import { bounds } from "./camera";
import type { Viewer } from "../core/viewer";

export interface FloorPlansApi {
  views: OBC.Views;
  refresh(): Promise<void>;
  open(id: string): void;
  exit(): void;
  readonly activeId: string | null;
  readonly onChanged: Set<() => void>;
}

export function setupFloorPlans(viewer: Viewer): FloorPlansApi {
  const { components, world } = viewer;
  const fragments = components.get(OBC.FragmentsManager);

  const views = components.get(OBC.Views);
  const styler = components.get(OBF.ClipStyler);
  const edgeKey = "open-floor-plan";
  views.world = world;

  // A plan's camera takes its width from the 3D view's size when the plan is
  // created (on model load). If the view had no size then (window minimised,
  // panel hidden), the width is NaN for good and the plan stays blank, so
  // rebuild it from the current size when the plan opens.
  const repairPlanFrustum = (camera: OBC.OrthoPerspectiveCamera) => {
    const ortho = camera.threeOrtho;
    const size = world.renderer?.getSize();
    if (!size || size.x === 0 || size.y === 0) return;
    const valid = (n: number) => Number.isFinite(n) && n !== 0;
    if ([ortho.left, ortho.right, ortho.top, ortho.bottom].every(valid)) return;
    const halfHeight = valid(ortho.top) ? Math.abs(ortho.top) : 50;
    const halfWidth = (halfHeight * size.x) / size.y;
    ortho.left = -halfWidth;
    ortho.right = halfWidth;
    ortho.top = halfHeight;
    ortho.bottom = -halfHeight;
    ortho.updateProjectionMatrix();
  };

  let activeId: string | null = null;
  const onChanged = new Set<() => void>();
  const notify = () => {
    for (const listener of onChanged) listener();
  };

  const api: FloorPlansApi = {
    views,
    get activeId() {
      return activeId;
    },
    onChanged,
    refresh: async () => {
      api.exit();
      for (const [id, view] of [...views.list]) {
        view.dispose();
        views.list.delete(id);
      }
      if (fragments.list.size) await views.createFromIfcStoreys({ world, offset: 1.25 });
      notify();
    },
    open: (id: string) => {
      api.exit();
      views.open(id);
      const view = views.list.get(id);
      if (view) {
        repairPlanFrustum(view.camera);
        const edges = styler.createFromView(view, {
          world,
          id: edgeKey,
          link: false,
          items: { all: { style: "cut" } },
        });
        edges.visible = true;
        void edges.update();
        const box = bounds(viewer),
          center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const { threeOrtho: ortho, controls } = view.camera;
        const scale = Math.min(
          (ortho.right - ortho.left) / size.x,
          (ortho.top - ortho.bottom) / size.z,
        );
        if (Number.isFinite(scale) && scale > 0) void controls.zoomTo(scale * 0.73, false);
        void controls.setLookAt(
          center.x,
          view.distance + 10,
          center.z + 0.001,
          center.x,
          view.distance,
          center.z,
          false,
        );
        void fragments.core.update(true);
      }
      activeId = id;
      notify();
    },
    exit: () => {
      if (activeId === null) return;
      styler.list.delete(edgeKey);
      views.close();
      activeId = null;
      notify();
    },
  };

  return api;
}
