import * as THREE from "three";
import type { Viewer } from "../core/viewer";
import { directions, frame } from "../features/camera";
import type { ToolCoordinator } from "../features/tools";
import type { FloorPlansApi } from "../features/floorplans";
import { button, el, icon } from "./icons";
import { menu, help, type Layout } from "./layout";
import { run, showStatus } from "./status";
import type { Studio } from "../studio";

export function toolbar(
  ui: Layout,
  viewer: Viewer,
  tools: ToolCoordinator,
  plans: FloorPlansApi,
  grid: { visible: boolean },
  actions: Record<string, () => void>,
  clearCuts: () => void,
  clearMeasures: () => void,
  studio: Studio,
) {
  studio.onChanged.add(() => {
    xray.setAttribute("aria-pressed", String(studio.focused));
    if (studio.focused) xray.disabled = false;
    xray.hidden = !studio.on || !studio.available;
  });
  const { get } = ui;
  const stage = get("#stage"),
    dock = get("#dock");
  const camera = viewer.world.camera;
  const utility = get("#utility");
  const focus = button("corners-out", "Focus mode (Space)", () => {
    const active = document.body.classList.toggle("focus");
    if (active && ui.narrow.matches) {
      ui.left.toggle(false);
      ui.right.toggle(false);
    }
    focus.innerHTML = icon(active ? "corners-in" : "corners-out");
  });
  const snapshot = button("camera", "Save view as PNG", () => {
    const renderer = viewer.world.renderer!.three;
    studio.renderNow();
    const canvas = el("canvas");
    canvas.width = renderer.domElement.width;
    canvas.height = renderer.domElement.height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#edf1f7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(renderer.domElement, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = el("a");
      a.href = URL.createObjectURL(blob);
      a.download = document.title + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    });
  });
  utility.append(snapshot, focus, button("question", "Shortcuts and help (?)", help));
  const group = (key: string, glyph: string, label: string, title: string, action: () => void) => {
    const b = button(glyph, title, action);
    b.append(el("span", "", label));
    b.dataset.id = key;
    b.addEventListener("click", () => b.blur());
    dock.append(b);
    return b;
  };
  group("select", "cursor-fill", "Select", "Select elements", () => tools.deactivateAll());
  dock.append(el("i"));
  group("length", "ruler", "Distance", "Measure distance (D)", () => tools.toggle("length"));
  group("area", "polygon", "Area", "Measure area (M)", () => tools.toggle("area"));
  group("section", "square-half", "Section", "Section plane (S)", () => tools.toggle("section"));
  dock.append(el("i"));
  const hide = group("hide", "eye-slash", "Hide", "Hide selection (H)", actions.h);
  const isolate = group("isolate", "cube-focus", "Isolate", "Isolate selection (I)", actions.i);
  const xray = group("xray", "cube-transparent", "X-ray", "X-ray around the selection (X)", actions.x);
  group("all", "eye", "Show all", "Show all (A)", actions.a);
  const clear = group("clear", "eraser", "Clear", "Clear cuts or measurements", () => {
    const list = el("div");
    list.append(
      button(
        "square-half",
        "Clear cuts",
        () => {
          tools.deactivateAll();
          clearCuts();
        },
        "Clear cuts",
      ),
      button(
        "ruler",
        "Clear measurements",
        () => {
          tools.deactivateAll();
          clearMeasures();
        },
        "Clear measurements",
      ),
    );
    menu(clear, list);
  });
  const hint = get("#hint");
  const update = () => {
    for (const b of dock.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.dataset.id === (tools.active || "select")));
    xray.setAttribute("aria-pressed", String(studio.focused));
    hint.hidden = !tools.active;
    if (tools.active) {
      hint.textContent = {
        length: "Double-click two points",
        area: "Double-click corners · Enter to finish",
        section: "Double-click a surface · Drag the arrow",
      }[tools.active];
      hint.append(button("x", "Finish tool", () => tools.deactivateAll(), "Esc"));
    }
  };
  tools.onChanged.add(update);
  update();
  const choose = (name: keyof typeof directions) => {
    plans.exit();
    run(frame(viewer, undefined, name));
  };
  const view = button("cube", "View and projection", () => {
    if (plans.activeId) {
      plans.exit();
      return;
    }
    const list = el("div");
    const next = camera.projection.current === "Perspective" ? "Orthographic" : "Perspective";
    list.append(
      button(
        "cube-transparent",
        next,
        () => run(camera.projection.toggle()),
        "Use " + next.toLowerCase(),
      ),
      el("hr"),
    );
    if (studio.available)
      list.append(
        button(
          studio.enabled ? "blueprint" : "sun-horizon",
          "Change the look",
          () => studio.setEnabled(!studio.enabled),
          studio.enabled ? "Plain technical look" : "Realistic look",
        ),
        el("hr"),
      );
    for (const key of Object.keys(directions) as (keyof typeof directions)[]) {
      list.append(button(key === "Isometric" ? "cube" : "square", key, () => choose(key), key));
    }
    menu(view, list);
  });
  const renderView = () => {
    view.innerHTML = icon(plans.activeId ? "arrow-left" : "cube");
    view.append(document.createTextNode(plans.activeId ? "Exit plan" : camera.projection.current));
    if (!plans.activeId) view.insertAdjacentHTML("beforeend", icon("caret-down"));
    grid.visible = !plans.activeId && showGrid;
    stage.classList.toggle("plan", !!plans.activeId);
  };
  let showGrid = true;
  plans.onChanged.add(renderView);
  camera.projection.onChanged.add(renderView);
  renderView();
  get(".top").append(view);
  const toggleGrid = button("grid-four", "Toggle grid", () => {
    showGrid = !showGrid;
    renderView();
    toggleGrid.setAttribute("aria-pressed", String(showGrid));
  });
  const zoom = (amount: number) => {
    const ctrl = viewer.world.camera.controls;
    if (viewer.world.camera.three instanceof THREE.OrthographicCamera)
      run(ctrl.zoomTo(viewer.world.camera.three.zoom * amount, true));
    else run(ctrl.dollyTo(ctrl.distance / amount, true));
  };
  get(".side").append(
    button("house", "Home view", () => choose("Isometric")),
    button("corners-out", "Fit model or selection (F)", actions.f),
    el("hr"),
    button("plus", "Zoom in", () => zoom(1.25)),
    button("minus", "Zoom out", () => zoom(0.8)),
    el("hr"),
    toggleGrid,
  );
  // Match the cube's CSS coordinate system to the active camera.
  const compass = el("div", "compass");
  const cube = el("div", "cube");
  compass.append(cube);
  stage.append(compass);
  for (const key of ["Front", "Right", "Back", "Left", "Top", "Bottom"] as const) {
    const face = el("button", key, key);
    face.onclick = () => choose(key);
    cube.append(face);
  }
  let last = "";
  viewer.world.onAfterUpdate.add(() => {
    const m = viewer.world.camera.three.matrixWorldInverse.elements;
    const value = [m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1]
      .map((n) => n.toFixed(4))
      .join(",");
    if (value !== last) cube.style.transform = "matrix3d(" + value + ")";
    last = value;
  });
  window.addEventListener("keydown", (e) => {
    if (
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.repeat ||
      document.querySelector("dialog[open],.popover,.screening") ||
      document.body.classList.contains("walking") ||
      (e.target as Element).closest("input,textarea,select,[contenteditable]")
    )
      return;
    const key = e.key.toLowerCase();
    if (key === " " && (e.target as Element).closest("button:focus-visible")) return;
    const commands: Record<string, () => void> = {
      ...actions,
      " ": () => focus.click(),
      "?": help,
      d: () => tools.toggle("length"),
      m: () => tools.toggle("area"),
      s: () => tools.toggle("section"),
      escape: () => {
        if (tools.active) tools.deactivateAll();
        else actions.escape();
      },
    };
    if (Object.hasOwn(commands, key)) {
      e.preventDefault();
      if (dock.hidden && !["?", " "].includes(key)) {
        showStatus("Open an IFC first.");
        return;
      }
      commands[key]();
    }
  });
  return (loaded: boolean, selected: boolean) => {
    dock.hidden = !loaded;
    hide.disabled = isolate.disabled = !selected;
    xray.disabled = !selected && !studio.focused;
    snapshot.disabled = !loaded;
  };
}
