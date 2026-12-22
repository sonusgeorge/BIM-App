import { button, el, icon } from "./icons";

export function createLayout(root: HTMLElement) {
  root.innerHTML = `
    <header>
      <div class="brand"><svg viewBox="0 0 36 36" aria-hidden="true">
        <path fill="#2357ed" d="M2 9 17.9 0 34 9 18 18z"/>
        <path fill="#173caa" d="M2 12 17 20.4V36L2 27.4z"/>
        <path fill="#5485ff" d="M34 12 19.5 20.4V36L34 27.4z"/>
        <path fill="white" d="m7 10 11-6 2.7 1.5-11 6zM24 21l6-3.5v3L24 24z"/></svg>
        <span>BIM <b>Viewer</b></span></div>
      <i></i><div id="files"></div>
      <div class="spacer"></div><div id="ask"></div><div id="utility"></div><i></i><div id="open"></div>
    </header>
    <main>
      <aside class="left">
        <div class="title">Explorer</div>
        <nav></nav>
        <div id="model" class="pane"></div>
        <div id="plans" class="pane" hidden></div>
        <div id="saved" class="pane" hidden></div>
      </aside>
      <section id="stage">
        <div id="canvas"></div>
        <div class="hud top"></div><div class="hud side"></div>
        <div id="dock"></div>
        <div id="hint" hidden></div>
      </section>
      <aside class="right">
        <div class="title">Inspector</div>
        <nav></nav>
        <div id="properties" class="pane"></div>
        <div id="quantities" class="pane" hidden></div>
      </aside>
    </main>
    <footer><div id="state"></div><div id="stats"></div>
      <div class="spacer"></div><div class="guide">${icon("mouse-simple")} Drag to orbit <em>·</em> Right drag to pan <em>·</em> Scroll to zoom</div>
      <div class="spacer"></div><div id="units"></div><i></i><div title="Your files are processed on this device">${icon("shield-check")} Local session</div>
    </footer>`;
  const get = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const narrow = matchMedia("(max-width: 960px)");
  function panel(side: "left" | "right", tabs: string[][]) {
    const pane = get("." + side),
      nav = pane.querySelector("nav")!;
    const toggle = (force?: boolean) => {
      const open =
        force ??
        (narrow.matches ? !pane.classList.contains("overlay") : pane.classList.contains("closed"));
      pane.classList.toggle("closed", !open);
      pane.classList.toggle("overlay", open && narrow.matches);
      if (open && narrow.matches)
        get(side === "left" ? ".right" : ".left").classList.remove("overlay");
    };
    const label = side === "left" ? "explorer" : "inspector";
    pane
      .querySelector(".title")!
      .append(button("sidebar-simple", "Close " + label, () => toggle(false)));
    const opener = button("sidebar-simple", "Open " + label, () => toggle(true));
    opener.className = "opener " + side + "-open";
    get("#stage").append(opener);
    const select = (name: string) => {
      for (const child of nav.children)
        child.setAttribute("aria-pressed", String(child.id === name + "-tab"));
      for (const [id] of tabs) get("#" + id).hidden = id !== name;
      if (name === "quantities") get("#quantities").dispatchEvent(new Event("reveal"));
    };
    for (const [id, title, glyph] of tabs) {
      const tab = button(glyph, title, () => select(id), title);
      tab.id = id + "-tab";
      nav.append(tab);
    }
    select(tabs[0][0]);
    return { toggle, select };
  }
  const left = panel("left", [
    ["model", "Model", "tree-structure"],
    ["plans", "Plans", "blueprint"],
    ["saved", "Views", "bookmark-simple"],
  ]);
  const right = panel("right", [
    ["properties", "Properties", "sliders-horizontal"],
    ["quantities", "Quantities", "table"],
  ]);
  const viewport = get("#canvas");
  viewport.addEventListener("pointerdown", () => {
    if (narrow.matches) {
      left.toggle(false);
      right.toggle(false);
    }
  });
  return { get, viewport, left, right, narrow };
}
export type Layout = ReturnType<typeof createLayout>;

export function menu(anchor: HTMLElement, content: HTMLElement) {
  const previous = document.querySelector(".popover");
  previous?.remove();
  const box = anchor.getBoundingClientRect();
  content.classList.add("popover");
  document.body.append(content);
  content.style.left = Math.max(8, Math.min(box.left, innerWidth - content.offsetWidth - 8)) + "px";
  content.style.top =
    Math.max(8, Math.min(box.bottom + 6, innerHeight - content.offsetHeight - 8)) + "px";
  const close = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== "Escape") return;
    if (e.type === "pointerdown" && content.contains(e.target as Node)) return;
    content.remove();
    document.removeEventListener("pointerdown", close);
    document.removeEventListener("keydown", close);
    window.removeEventListener("resize", close);
  };
  content.addEventListener("click", (e) => {
    if ((e.target as Element).closest("button")) close(e);
  });
  document.addEventListener("pointerdown", close);
  document.addEventListener("keydown", close);
  window.addEventListener("resize", close);
}

export function help() {
  const dialog = el("dialog");
  const title = el("div", "title", "Navigation & shortcuts");
  title.append(button("x", "Close", () => dialog.close()));
  dialog.append(title);
  for (const [action, key] of [
    ["Orbit / pan / zoom", "Drag / right drag / scroll"],
    ["Select multiple", "Ctrl + click"],
    ["Ask or tell the viewer", "Ctrl + K"],
    ["Walk through the building", "W"],
    ["X-ray around the selection", "X"],
    ["Search model", "/"],
    ["Fit model or selection", "F"],
    ["Hide / isolate / show all", "H / I / A"],
    ["Distance / area / section", "D / M / S"],
    ["Place point or cut", "Double-click"],
    ["Complete area", "Enter"],
    ["Delete hovered cut or measurement", "Delete"],
    ["Focus mode", "Space"],
    ["Cancel or clear selection", "Esc"],
  ]) {
    const row = el("div", "key", action);
    row.append(el("kbd", "", key));
    dialog.append(row);
  }
  dialog.append(
    el(
      "p",
      "muted",
      "Drop IFC files anywhere to open. From Revit use BIM Viewer → Open in Viewer. Powered by That Open Company and Three.js.",
    ),
  );
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
}
