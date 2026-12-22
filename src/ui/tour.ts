import type { Catalog } from "../features/catalog";
import type { Viewer } from "../core/viewer";
import type { Studio } from "../studio";
import { Walk } from "../studio/walk";
import { button, el, icon } from "./icons";
import type { Layout } from "./layout";
import { failure, showProgress, showStatus } from "./status";

/** Walk mode: hides the tools and leaves a floor picker. */
export function walkMode(ui: Layout, viewer: Viewer, studio: Studio, before: () => void) {
  const walk = new Walk(viewer, studio);
  const bar = el("div", "walk-bar");
  bar.hidden = true;
  const floors = el("div", "walk-floors");
  const touch = matchMedia("(pointer: coarse)").matches;
  const how = el(
    "span",
    "walk-how",
    touch
      ? "Drag to look, double-tap to go there"
      : "Drag to look. W A S D to walk, Shift to run, or double-click where you want to go",
  );
  const leave = button("x", "Leave walk-through (Esc)", () => walk.leave(), "Leave");
  bar.append(floors, how, leave);
  ui.get("#stage").append(bar);
  walk.onChanged.add(() => {
    document.body.classList.toggle("walking", walk.active);
    bar.hidden = !walk.active;
    if (!walk.active) return;
    const names = studio.bands.map((b) => b.names[0] ?? "Model");
    if (floors.childElementCount !== names.length || floors.textContent !== names.join(""))
      floors.replaceChildren(
        ...names.map((name, i) => {
          const b = button("stack", "Go to " + name, () => {
            if (!walk.stand(i)) showStatus("There is nowhere to stand on " + name + ".");
            b.blur();
          }, name);
          b.querySelector("svg")!.remove();
          return b;
        }),
      );
    [...floors.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === walk.band)));
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !walk.active || document.querySelector("dialog[open]")) return;
      e.stopImmediatePropagation();
      walk.leave();
    },
    true,
  );
  let loading = false;
  async function start(level?: string) {
    if (loading) return;
    loading = true;
    before();
    try {
      if (!walk.active) showProgress("Preparing the walk-through…");
      const band = level
        ? studio.bands.findIndex((b) => b.names.includes(level))
        : Math.max(0, studio.bands.findIndex((b) => b.y > -0.8));
      const preparing = walk.prepare();
      await preparing;
      showProgress("");
      if (!(await walk.enter(Math.max(0, band))))
        showStatus("There is nowhere to stand in this model.", "error");
    } catch (e) {
      showProgress("");
      failure(e);
    } finally {
      loading = false;
    }
  }
  return { walk, start };
}

/** Film mode: draws the film while you look on, then plays it and offers to save it. */
export function filmMode(
  viewer: Viewer,
  studio: Studio,
  active: () => Catalog | undefined,
  before: () => void,
) {
  let running = false;
  async function start() {
    const data = active();
    if (!data || running) return;
    running = true;
    try {
      await show(data);
    } catch (e) {
      failure(e);
    } finally {
      running = false;
    }
  }
  async function show(data: Catalog) {
    before();
    const screen = el("div", "screening");
    const bar = el("div", "screening-bar");
    const line = el("progress");
    const note = el("span", "", "Making your film");
    const camera = viewer.world.camera;
    if (camera.projection.current !== "Perspective") await camera.projection.set("Perspective");
    const { Film } = await import("../studio/film");
    const storeys = studio.bands.length;
    const title = data.model.modelId.replace(/\.ifc$/i, "").replace(/_+/g, " ");
    const film = new Film(viewer, studio, {
      title,
      facts: [
        [data.parts.length.toLocaleString(), "elements"],
        [String(storeys), storeys === 1 ? "floor" : "floors"],
        [String(data.categories.size), "categories"],
      ],
    });
    const stop = button("x", "Stop film", () => film.stop(), "Stop");
    bar.append(note, line, stop);
    screen.append(film.canvas, bar);
    document.body.append(screen);
    const escape = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") film.stop();
    };
    window.addEventListener("keydown", escape, true);
    let video: Blob | null = null;
    try {
      let saving = true;
      video = await film.make((part, recording) => {
        line.value = part;
        saving = recording;
        if (!recording) note.textContent = "Playing";
      });
      if (!saving) showStatus("This browser cannot save video, so the film was only played.");
    } finally {
      window.removeEventListener("keydown", escape, true);
      screen.remove();
    }
    if (video) offer(video, title);
  }
  function offer(video: Blob, title: string) {
    const url = URL.createObjectURL(video);
    const kind = video.type.includes("mp4") ? "mp4" : "webm";
    const dialog = el("dialog", "premiere");
    const head = el("div", "title", "Your film is ready");
    head.append(button("x", "Close", () => dialog.close()));
    const player = el("video");
    player.src = url;
    player.controls = true;
    player.autoplay = true;
    player.muted = true;
    const save = el("a", "save");
    save.href = url;
    save.download = title + "." + kind;
    save.innerHTML = icon("download-simple");
    save.append(`Save video (${(video.size / 1048576).toFixed(0)} MB)`);
    const row = el("div", "premiere-row");
    row.append(save, el("span", "muted", "It stays on this device until you share it."));
    dialog.append(head, player, row);
    document.body.append(dialog);
    dialog.onclose = () => {
      URL.revokeObjectURL(url);
      dialog.remove();
    };
    dialog.showModal();
  }
  return start;
}
