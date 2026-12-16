import "./style.css";
import * as OBF from "@thatopen/components-front";
import * as THREE from "three";
import { createViewer } from "./core/viewer";
import { initLoading, loadModelFile, loadSample, sampleId } from "./core/loader";
import { pruneStaleCache } from "./core/cache";
import { getModelUnits } from "./core/units";
import { modelUrlFromSearch, fetchModelFile } from "./core/remote";
import { setupFloorPlans } from "./features/floorplans";
import { setupSelection } from "./features/selection";
import { setupMeasurements } from "./features/measurements";
import { setupSections } from "./features/sections";
import { ToolCoordinator } from "./features/tools";
import { hideSelected, isolateSelected, showAll } from "./features/visibility";
import { catalog, type Catalog, type Part } from "./features/catalog";
import { frame, setupGround } from "./features/camera";
import { enableDropzone } from "./features/dropzone";
import { createLayout, menu } from "./ui/layout";
import { button, el, icon } from "./ui/icons";
import { failure, run, showProgress, showStatus } from "./ui/status";
import { heightSlice } from "./ui/slice";
import { toolbar } from "./ui/toolbar";
import { inspector } from "./ui/panels/properties";
import { explorer } from "./ui/panels/tree";
import { setupViews } from "./ui/panels/plans";
import { quantities } from "./ui/panels/quantities";

async function main() {
  const ui = createLayout(document.querySelector("#app")!);
  const { get, viewport } = ui;
  const viewer = createViewer(viewport);
  const fragments = initLoading(viewer);
  const ground = setupGround(viewer);
  setupSelection(viewer);
  const highlighter = viewer.components.get(OBF.Highlighter);
  highlighter.multiple = "ctrlKey";
  const tools = new ToolCoordinator();
  const cuts = setupSections(viewer, viewport),
    measure = setupMeasurements(viewer, () => getModelUnits(active?.model.modelId || ""));
  tools.register("section", cuts);
  tools.register("length", measure.length);
  tools.register("area", measure.area);
  tools.onChanged.add((id) => (highlighter.enabled = !id));
  const plans = setupFloorPlans(viewer);
  const resetViews = setupViews(get("#plans"), get("#saved"), plans, viewer);
  const models = new Map<string, Catalog>();
  let active: Catalog | undefined;
  let busy = false;
  const clear = () => run(highlighter.clear("select"));
  const select = async (parts: Part[]) => {
    if (!active) return;
    tools.deactivateAll();
    await highlighter.highlightByID(
      "select",
      { [active.model.modelId]: new Set(parts.map((p) => p.id)) },
      true,
      false,
    );
  };
  const pick = (parts: Part[]) => run(select(parts));
  const tree = explorer(
    get("#model"),
    pick,
    (parts) => run(select(parts).then(actions.i)),
    () => {
      clear();
      actions.a();
    },
  );
  const inspect = inspector(get("#properties"), pick, clear);
  const setReport = quantities(get("#quantities"), pick);
  const actions = {
    f: () =>
      run(
        (async () => {
          const box = new THREE.Box3();
          for (const [name, ids] of Object.entries(highlighter.selection.select || {})) {
            if (ids.size && models.has(name))
              box.union(await models.get(name)!.model.getMergedBox([...ids]));
          }
          await frame(viewer, box.isEmpty() ? undefined : box);
        })(),
      ),
    h: () => run(hideSelected(viewer).then(tree.sync)),
    i: () => run(isolateSelected(viewer).then(tree.sync)),
    a: () => run(showAll(viewer).then(tree.sync)),
    escape: clear,
    "/": () => {
      document.body.classList.remove("focus");
      ui.left.toggle(true);
      ui.left.select("model");
      tree.focus();
    },
  };
  const enable = toolbar(
    ui,
    viewer,
    tools,
    plans,
    ground.grid,
    actions,
    () => {
      endSlice();
      cuts.clearAll();
    },
    measure.clearAll,
  );
  plans.onChanged.add(() => ground.setPlan(!!plans.activeId));
  const endSlice = heightSlice(ui, viewer, plans, () => getModelUnits(active?.model.modelId || ""));
  const fileButton = button("cube", "Manage models", () => {
    if (busy) return;
    const list = el("div");
    list.append(el("div", "sub", "Active model"));
    for (const [name, data] of models) {
      const row = el("div", "inline");
      row.append(
        button(
          data === active ? "check" : "cube",
          "Inspect " + name,
          () => {
            clear();
            activate(data);
          },
          name,
        ),
        button("x", "Close " + name, () => enqueue(() => close(data))),
      );
      list.append(row);
    }
    if (!models.size)
      list.append(button("buildings", "Open sample", () => enqueue(sample), "Open sample"));
    list.append(button("folder-open", "Open IFC", () => input.click(), "Open IFC"));
    menu(fileButton, list);
  });
  get("#files").append(fileButton);
  const input = el("input");
  input.type = "file";
  input.multiple = true;
  input.accept = ".ifc";
  input.hidden = true;
  const open = button("folder-open", "Open IFC", () => input.click(), "Open IFC");
  open.className = "primary";
  get("#open").append(input, open);

  function updateSelection() {
    const map = highlighter.selection.select || {};
    const ids = active ? map[active.model.modelId] || new Set<number>() : new Set<number>();
    const count = Object.values(map).reduce((n, s) => n + s.size, 0);
    const parts = active
      ? [...ids].map((id) => active!.byId.get(id)).filter((p): p is Part => !!p)
      : [];
    tree.selected(ids);
    setReport.selection(ids);
    run(inspect(active, parts));
    enable(!!active, !!count);
    get("#stats").textContent = count
      ? count.toLocaleString() + " selected"
      : active
        ? active.parts.length.toLocaleString() + " elements"
        : "";
  }
  function activate(data?: Catalog) {
    active = data;
    const name = data?.model.modelId;
    document.title = name ? name + " · BIM Viewer" : "BIM Viewer";
    fileButton.innerHTML = icon("cube");
    fileButton.append(el("span", "truncate", name || "No model"));
    if (data?.sample) fileButton.append(el("small", "badge", "Sample"));
    if (models.size > 1) fileButton.append(el("small", "badge", "+" + (models.size - 1)));
    fileButton.insertAdjacentHTML("beforeend", icon("caret-down"));
    get("#state").textContent = data ? "Ready" : "No model";
    get("#units").textContent = name
      ? getModelUnits(name).system === "metric"
        ? "Metric · m"
        : "Imperial · ft"
      : "";
    tree.set(data);
    setReport.set(data);
    updateSelection();
    if (models.size > 1) run(tree.sync());
  }
  highlighter.events.select.onHighlight.add((map) => {
    const name = Object.keys(map).find((key) => map[key].size && models.has(key));
    if (name && active?.model.modelId !== name) activate(models.get(name));
    else updateSelection();
  });
  highlighter.events.select.onClear.add(() => queueMicrotask(updateSelection));

  async function close(data: Catalog) {
    endSlice();
    plans.exit();
    tools.deactivateAll();
    cuts.clearAll();
    measure.clearAll();
    resetViews();
    await highlighter.clear("select");
    const id = data.model.modelId;
    models.delete(id);
    activate(models.values().next().value);
    await fragments.core.disposeModel(id);
    await plans.refresh().catch(failure);
    ground.update(false);
    await showAll(viewer);
    await tree.sync();
    await frame(viewer);
  }
  async function ready(data: Catalog) {
    models.set(data.model.modelId, data);
    ground.update(data.sample);
    if (data.sample) {
      const setShadow = (child: THREE.Object3D) => {
        child.castShadow = child.receiveShadow = true;
      };
      data.model.object.traverse(setShadow);
      data.model.object.addEventListener("childadded" as never, (e: { child: THREE.Object3D }) =>
        e.child.traverse(setShadow),
      );
    }
    ui.left.select("model");
    ui.right.select("properties");
    activate(data);
    await frame(viewer, undefined, "Isometric", false);
    await fragments.core.update(true);
    await plans.refresh().catch(failure);
  }
  async function sample() {
    showProgress("Opening sample…");
    await ready(await catalog(await loadSample(fragments), true));
  }
  async function load(file: File) {
    const controller = new AbortController();
    const progress = (p: number) =>
      showProgress("Converting " + file.name, p, () => controller.abort());
    progress(0);
    try {
      const same = active?.sample && file.name.toLowerCase() === sampleId.toLowerCase() + ".ifc";
      if (same) await close(active!);
      const { model, cached } = await loadModelFile(fragments, file, controller.signal, progress);
      showProgress("Indexing " + file.name + "…");
      const data = await catalog(model, false, file.size);
      if (active?.sample) await close(active);
      else {
        plans.exit();
        await highlighter.clear("select");
      }
      await ready(data);
      showStatus(file.name + (cached ? " loaded from cache." : " converted and loaded."));
    } catch (e) {
      if (controller.signal.aborted) showStatus("Import cancelled.");
      else throw e;
    }
  }
  // Serialize imports to cap peak WASM memory and avoid overlapping camera,
  // storey and data updates when a folder of models is dropped.
  let queue = Promise.resolve();
  function enqueue(task: () => Promise<void>) {
    queue = queue
      .then(async () => {
        busy = true;
        fileButton.disabled = true;
        try {
          await task();
        } catch (e) {
          failure(e);
          for (const id of [...fragments.list.keys()])
            if (!models.has(id)) await fragments.core.disposeModel(id);
        } finally {
          busy = false;
          fileButton.disabled = false;
          showProgress("");
        }
      })
      .catch(failure);
  }
  const openFiles = (files: File[]) => files.forEach((file) => enqueue(() => load(file)));
  input.onchange = () => {
    openFiles([...input.files!]);
    input.value = "";
  };
  enableDropzone(document.body, openFiles);
  activate();
  void pruneStaleCache().catch(() => {});
  const url = modelUrlFromSearch(location.search, location.href);
  if (url)
    enqueue(async () => {
      showProgress("Downloading model…");
      const file = await fetchModelFile(url, (p) => showProgress("Downloading model…", p));
      await load(file);
    });
  else enqueue(sample);
}
main().catch(failure);
