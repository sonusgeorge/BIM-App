import "./style.css";
import * as BUI from "@thatopen/ui";
import * as OBC from "@thatopen/components";
import { createViewer } from "./core/viewer";
import { initLoading, loadModelFile } from "./core/loader";
import { createLayout } from "./ui/layout";
import { createToolbar, type ToolbarHandlers } from "./ui/toolbar";
import { createTreePanel } from "./ui/panels/tree";
import { createPropertiesPanel } from "./ui/panels/properties";
import { showProgress, showStatus } from "./ui/status";
import { enableDropzone } from "./features/dropzone";
import { setupSelection } from "./features/selection";
import { hideSelected, isolateSelected, showAll } from "./features/visibility";
import { fitToView } from "./features/camera";
import { registerIcons } from "./ui/icons";
import { pruneStaleCache } from "./core/cache";

async function main() {
  BUI.Manager.init();
  registerIcons();
  pruneStaleCache().catch((error: unknown) =>
    console.warn("[bim-viewer] cache cleanup skipped:", error),
  );

  const app = document.getElementById("app")!;
  const layout = createLayout(app);

  const viewer = createViewer(layout.viewport);
  await initLoading(viewer);

  setupSelection(viewer);
  layout.setRightPanel(createPropertiesPanel(viewer));

  const openFile = async (file: File) => {
    try {
      showProgress(`Converting ${file.name}…`, 0);
      const result = await loadModelFile(viewer, file, (p) =>
        showProgress(`Converting ${file.name}…`, p),
      );
      showProgress("", null);
      // Frame the building automatically when it's the first model opened.
      if (viewer.components.get(OBC.FragmentsManager).list.size === 1) {
        await fitToView(viewer);
      }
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
  };
  layout.setToolbar(createToolbar(handlers));
  layout.setLeftPanel(createTreePanel(viewer));

  enableDropzone(layout.viewport, (files) => {
    for (const file of files) void openFile(file);
  });
}

main().catch((error: unknown) => {
  showStatus(error instanceof Error ? error.message : String(error), "error");
});
