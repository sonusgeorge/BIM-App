import "./style.css";
import * as BUI from "@thatopen/ui";
import * as OBC from "@thatopen/components";
import { createViewer } from "./core/viewer";
import { initLoading, loadModelFile } from "./core/loader";
import { pruneStaleCache } from "./core/cache";
import { fetchModelFile, modelUrlFromSearch } from "./core/remote";
import { createLayout } from "./ui/layout";
import { createToolbar, type ToolbarHandlers } from "./ui/toolbar";
import { createTreePanel } from "./ui/panels/tree";
import { createPropertiesPanel } from "./ui/panels/properties";
import { createPlansPanel } from "./ui/panels/plans";
import { createFinderSection } from "./ui/panels/finder";
import { createQuantitiesPanel } from "./ui/panels/quantities";
import { showProgress, showStatus } from "./ui/status";
import { registerIcons } from "./ui/icons";
import { enableDropzone } from "./features/dropzone";
import { setupSelection } from "./features/selection";
import { hideSelected, isolateSelected, showAll } from "./features/visibility";
import { fitToView } from "./features/camera";
import { ToolCoordinator, wireEscKey, type ToolId } from "./features/tools";
import { setupSections } from "./features/sections";
import { setupMeasurements } from "./features/measurements";
import { setupFloorPlans } from "./features/floorplans";
import { setupFinder } from "./features/finder";

async function main() {
  // No fade-in animation: it hides every button until the animation runs,
  // and a model opened via ?model= keeps the main thread busy converting,
  // so the toolbar and panels stayed blank for the whole conversion.
  BUI.Manager.init("", false);
  registerIcons();
  pruneStaleCache().catch((error: unknown) =>
    console.warn("[bim-viewer] cache cleanup skipped:", error),
  );

  const app = document.getElementById("app")!;
  const layout = createLayout(app);

  const viewer = createViewer(layout.viewport);
  await initLoading(viewer);
  const fragments = viewer.components.get(OBC.FragmentsManager);

  setupSelection(viewer);
  layout.setRightPanel(createPropertiesPanel(viewer));
  layout.setQuantitiesPanel(createQuantitiesPanel(viewer));

  const coordinator = new ToolCoordinator();
  wireEscKey(coordinator);
  const sections = setupSections(viewer, layout.viewport);
  coordinator.register("section", sections);
  const measurements = setupMeasurements(viewer);
  coordinator.register("length", measurements.length);
  coordinator.register("area", measurements.area);

  const openFile = async (file: File) => {
    try {
      showProgress(`Converting ${file.name}…`, 0);
      const result = await loadModelFile(viewer, file, (p) =>
        showProgress(`Converting ${file.name}…`, p),
      );
      showProgress("", null);
      // Frame the building automatically when it's the first model opened.
      if (fragments.list.size === 1) await fitToView(viewer);
      showStatus(
        result.fromCache
          ? `${file.name} loaded from cache.`
          : `${file.name} converted and loaded.`,
        "info",
      );
    } catch (error) {
      showProgress("", null);
      showStatus(error instanceof Error ? error.message : String(error), "error");
    }
  };

  const runAction = (action: Promise<void>) => {
    action.catch((error: unknown) => {
      showStatus(error instanceof Error ? error.message : String(error), "error");
    });
  };

  const handlers: ToolbarHandlers = {
    onOpenFile: openFile,
    onFit: () => runAction(fitToView(viewer)),
    onHide: () => runAction(hideSelected(viewer)),
    onIsolate: () => runAction(isolateSelected(viewer)),
    onShowAll: () => runAction(showAll(viewer)),
    onToggleSection: () => coordinator.toggle("section"),
    onClearSections: () => sections.clearAll(),
    onToggleLength: () => coordinator.toggle("length"),
    onToggleArea: () => coordinator.toggle("area"),
    onClearMeasurements: () => measurements.clearAll(),
  };
  const toolbar = createToolbar(handlers);
  coordinator.onChanged.add(toolbar.setActiveTool);
  const toolHints: Record<ToolId, string> = {
    section: "Double-click a surface to cut there; drag the arrow to slide the cut. Esc to finish.",
    length: "Double-click two points to measure a distance. Esc to finish.",
    area: "Double-click each corner, then press Enter to finish. Esc to cancel.",
  };
  coordinator.onChanged.add((id) => {
    if (id) showStatus(toolHints[id], "info");
  });
  layout.setToolbar(toolbar.element);

  const syncToolEnablement = () => {
    const hasModels = fragments.list.size > 0;
    toolbar.setToolsEnabled(hasModels);
    if (!hasModels) coordinator.deactivateAll();
  };
  fragments.list.onItemSet.add(syncToolEnablement);
  fragments.list.onItemDeleted.add(syncToolEnablement);
  syncToolEnablement();

  const finder = setupFinder(viewer);
  layout.setLeftPanel(createTreePanel(viewer, createFinderSection(finder, viewer)));
  const floorPlans = setupFloorPlans(viewer);
  layout.setFloorPlansPanel(createPlansPanel(floorPlans));
  enableDropzone(layout.viewport, (files) => {
    for (const file of files) void openFile(file);
  });

  // ?model=<url>: open a model handed over by a link, e.g. the Revit
  // "Open in BIM Viewer" button, which serves the export from this computer.
  const modelUrl = modelUrlFromSearch(window.location.search, window.location.href);
  if (modelUrl) {
    try {
      showProgress("Downloading model…", 0);
      const file = await fetchModelFile(modelUrl, (p) =>
        showProgress("Downloading model…", p),
      );
      await openFile(file);
    } catch (error) {
      showProgress("", null);
      showStatus(error instanceof Error ? error.message : String(error), "error");
    }
  }
}

main().catch((error: unknown) => {
  showStatus(error instanceof Error ? error.message : String(error), "error");
});
