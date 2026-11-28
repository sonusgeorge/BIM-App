import * as OBC from "@thatopen/components";
// Bundled with the app (instead of OBC.FragmentsManager.getWorker(), which
// downloads it from unpkg.com on every start — fails offline/behind firewalls).
import fragmentsWorkerUrl from "@thatopen/fragments/worker?url";
import type { Viewer } from "./viewer";
import { isProbablyIfc, isRevitFileName } from "./validate";
import {
  cacheKey,
  deleteCachedFragments,
  getCachedFragments,
  getCachedUnitSystem,
  putCachedFragments,
  putCachedUnitSystem,
} from "./cache";
import {
  detectUnitsFromIfc,
  IMPERIAL_UNITS,
  METRIC_UNITS,
  setModelUnits,
} from "./units";

const inFlight = new Set<string>();

/** Must be called exactly once to initialize loading infrastructure and event listeners. */
export async function initLoading(viewer: Viewer): Promise<void> {
  const { components, world } = viewer;

  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(fragmentsWorkerUrl);

  world.camera.controls.addEventListener("update", () =>
    fragments.core.update(),
  );

  fragments.list.onItemSet.add(({ value: model }) => {
    model.useCamera(world.camera.three);
    world.scene.three.add(model.object);
    fragments.core.update(true);
  });

  const ifcLoader = components.get(OBC.IfcLoader);
  // autoSetWasm resolves the WASM version from a stale release constant in
  // @thatopen/components, fetching a binary that mismatches the bundled
  // web-ifc glue code. Serve the matching binary ourselves instead
  // (staged into public/wasm/ by scripts/copy-wasm.mjs).
  await ifcLoader.setup({
    autoSetWasm: false,
    wasm: {
      // Resolved against the page so it also works under a sub-path deploy.
      path: new URL(`${import.meta.env.BASE_URL}wasm/`, window.location.href).href,
      absolute: true,
    },
  });
}

export async function loadModelFile(
  viewer: Viewer,
  file: File,
  onProgress?: (progress: number) => void,
): Promise<{ modelId: string; fromCache: boolean }> {
  const { components } = viewer;
  const fragments = components.get(OBC.FragmentsManager);
  const modelId = file.name.replace(/\.[^.]+$/, "");

  if (isRevitFileName(file.name)) {
    throw new Error(
      `"${file.name}" is a Revit file, which browsers can't read. In Revit, use BIM Viewer → Open in Viewer, or File → Export → IFC and open the .ifc here.`,
    );
  }

  if (inFlight.has(modelId) || fragments.list.has(modelId)) {
    throw new Error(`"${file.name}" is already loaded.`);
  }

  inFlight.add(modelId);
  try {
    const key = cacheKey(file);
    let cached: ArrayBuffer | undefined;
    try {
      cached = await getCachedFragments(key);
    } catch (error) {
      console.warn("[bim-viewer] fragments cache unavailable:", error);
    }
    if (cached) {
      const cachedSystem = await getCachedUnitSystem(key).catch(() => undefined);
      setModelUnits(
        modelId,
        cachedSystem === "imperial" ? IMPERIAL_UNITS : METRIC_UNITS,
      );
      try {
        await fragments.core.load(cached, { modelId });
        return { modelId, fromCache: true };
      } catch (error) {
        // Corrupt or incompatible cache entry: drop it and convert afresh.
        console.warn("[bim-viewer] cached model unreadable, re-converting:", error);
        await deleteCachedFragments(key).catch(() => undefined);
        if (fragments.list.has(modelId)) await fragments.core.disposeModel(modelId);
      }
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    if (!isProbablyIfc(buffer)) {
      throw new Error(
        `"${file.name}" couldn't be read as an IFC file. Export it from Revit via File → Export → IFC and try again.`,
      );
    }

    // Units are declared near the top of the file (IFCUNITASSIGNMENT).
    const headerText = new TextDecoder().decode(
      buffer.subarray(0, Math.min(buffer.length, 500_000)),
    );
    const units = detectUnitsFromIfc(headerText);
    setModelUnits(modelId, units);
    putCachedUnitSystem(key, units.system).catch((error) =>
      console.warn("[bim-viewer] units cache unavailable:", error),
    );

    const ifcLoader = components.get(OBC.IfcLoader);
    await ifcLoader.load(buffer, false, modelId, {
      processData: { progressCallback: onProgress },
    });

    const model = fragments.list.get(modelId);
    if (model) {
      try {
        const fragBuffer = await model.getBuffer(false);
        await putCachedFragments(key, fragBuffer);
      } catch (error) {
        console.warn("[bim-viewer] fragments cache unavailable:", error);
      }
    }

    return { modelId, fromCache: false };
  } finally {
    inFlight.delete(modelId);
  }
}
