import * as OBC from "@thatopen/components";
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
      await views.createFromIfcStoreys({ world });
      notify();
    },
    open: (id: string) => {
      views.open(id);
      const view = views.list.get(id);
      if (view) repairPlanFrustum(view.camera);
      activeId = id;
      notify();
    },
    exit: () => {
      if (activeId === null) return;
      views.close();
      activeId = null;
      notify();
    },
  };

  // onModelLoaded (not list.onItemSet): the list entry appears before the
  // model's data is ready in the worker, so early queries fail.
  fragments.core.onModelLoaded.add(() => void api.refresh());
  fragments.list.onItemDeleted.add(() => void api.refresh());

  return api;
}
