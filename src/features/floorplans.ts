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
