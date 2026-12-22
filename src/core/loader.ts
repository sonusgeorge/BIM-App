import * as OBC from "@thatopen/components";
import fragmentsWorkerUrl from "@thatopen/fragments/worker?url";
import type { Viewer } from "./viewer";
import { isProbablyIfc, isRevitFileName } from "./validate";
import { cacheKey, deleteCachedFragments, getCachedFragments, putCachedFragments } from "./cache";
import { detectUnitsFromIfc, setModelUnits } from "./units";
import { trueNorthFromIfc } from "../studio/sun";

const base = new URL(import.meta.env.BASE_URL + "wasm/", window.location.href);

export function initLoading({ components, world }: Viewer) {
  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(fragmentsWorkerUrl);
  fragments.core.settings.autoCoordinate = false;
  world.camera.controls.addEventListener("update", () => fragments.core.update());
  fragments.list.onItemSet.add(({ value: model }) => {
    model.useCamera(world.camera.three);
    world.scene.three.add(model.object);
    fragments.core.update(true);
  });
  return fragments;
}

function convert(bytes: Uint8Array, signal: AbortSignal, progress: (p: number) => void) {
  const worker = new Worker(new URL("./convert.worker.ts", import.meta.url), { type: "module" });
  let abort: () => void;
  return new Promise<Uint8Array>((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else if (data.result) resolve(data.result);
      else progress(data.progress);
    };
    worker.onerror = (e) => reject(new Error(e.message || "The IFC converter could not start."));
    worker.postMessage({ bytes, path: base.href }, [bytes.buffer]);
  }).finally(() => {
    signal.removeEventListener("abort", abort);
    worker.terminate();
  });
}

/** Degrees from the model's north to true north, from each file's header. */
export const northOf = new Map<string, number>();

export const sampleId = "Terrace House";
export async function loadSample(fragments: OBC.FragmentsManager) {
  const response = await fetch(new URL("terrace.frag", base));
  if (!response.ok) throw new Error("Sample unavailable. Open a local IFC to begin.");
  return fragments.core.load(await response.arrayBuffer(), { modelId: sampleId });
}

export async function loadModelFile(
  fragments: OBC.FragmentsManager,
  file: File,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  const id = file.name.replace(/\.[^.]+$/, "") || "Model";
  const modelId = Object.hasOwn(Object.prototype, id) ? "IFC " + id : id;
  if (isRevitFileName(file.name))
    throw new Error("In Revit, choose BIM Viewer → Open in Viewer or export an IFC first.");
  if (fragments.list.has(modelId)) throw new Error(file.name + " is already open. Close it first.");
  const head = new Uint8Array(await file.slice(0, 500_000).arrayBuffer());
  if (!isProbablyIfc(head)) throw new Error(file.name + " is not a readable IFC export.");
  // Read actual area and volume declarations even on a cache hit. An imperial
  // length alone doesn't guarantee the quantities are in square/cubic feet.
  const text = new TextDecoder().decode(head);
  setModelUnits(modelId, detectUnitsFromIfc(text));
  northOf.set(modelId, trueNorthFromIfc(text));
  const key = cacheKey(file);
  const cached = await getCachedFragments(key).catch(() => undefined);
  signal.throwIfAborted();
  if (cached) {
    try {
      return { model: await fragments.core.load(cached, { modelId }), cached: true };
    } catch {
      await deleteCachedFragments(key).catch(() => {});
      if (fragments.list.has(modelId)) await fragments.core.disposeModel(modelId);
    }
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const result = await convert(bytes, signal, progress);
  signal.throwIfAborted();
  // Cache the importer's output before transferring ownership to Fragments.
  const buffer =
    result.byteOffset === 0 && result.byteLength === result.buffer.byteLength
      ? (result.buffer as ArrayBuffer)
      : result.slice().buffer;
  if (navigator.storage && buffer.byteLength) {
    await putCachedFragments(key, buffer).catch((e) => console.warn("Model cache unavailable", e));
  }
  signal.throwIfAborted();
  const model = await fragments.core.load(result, { modelId });
  return { model, cached: false };
}
