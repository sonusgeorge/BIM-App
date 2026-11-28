import * as BUI from "@thatopen/ui";

export interface Layout {
  viewport: HTMLElement;
  setLeftPanel(el: HTMLElement): void;
  setRightPanel(el: HTMLElement): void;
  setFloorPlansPanel(el: HTMLElement): void;
  setQuantitiesPanel(el: HTMLElement): void;
  setToolbar(el: HTMLElement): void;
}

function createTabs(
  tabs: { name: string; label: string }[],
): { root: BUI.Tabs; panes: Map<string, HTMLElement> } {
  // Built from markup: bim-tabs/bim-tab set attributes in their constructors,
  // which document.createElement() rejects.
  const host = document.createElement("div");
  host.innerHTML = `<bim-tabs switchers-full>${tabs
    .map(({ name, label }) => `<bim-tab name="${name}" label="${label}"></bim-tab>`)
    .join("")}</bim-tabs>`;
  const root = host.firstElementChild as BUI.Tabs;
  const panes = new Map<string, HTMLElement>();
  for (const tab of root.querySelectorAll<BUI.Tab>("bim-tab")) {
    panes.set(tab.name, tab);
  }
  return { root, panes };
}

export function createLayout(root: HTMLElement): Layout {
  const grid = document.createElement("bim-grid") as BUI.Grid<["main"]>;

  const viewport = document.createElement("bim-viewport");
  const left = createTabs([
    { name: "model", label: "Model" },
    { name: "plans", label: "Floor plans" },
  ]);
  const right = createTabs([
    { name: "properties", label: "Properties" },
    { name: "quantities", label: "Quantities" },
  ]);
  const top = document.createElement("div");
  for (const el of [left.root, right.root, top]) el.style.overflow = "auto";

  grid.layouts = {
    main: {
      template: `
        "toolbar toolbar toolbar" auto
        "left viewport right" 1fr
        / 19rem 1fr 22rem
      `,
      elements: { toolbar: top, left: left.root, viewport, right: right.root },
    },
  };
  grid.layout = "main";
  root.append(grid);

  const setPane = (panes: Map<string, HTMLElement>, name: string) =>
    (el: HTMLElement) => panes.get(name)!.replaceChildren(el);

  return {
    viewport,
    setLeftPanel: setPane(left.panes, "model"),
    setFloorPlansPanel: setPane(left.panes, "plans"),
    setRightPanel: setPane(right.panes, "properties"),
    setQuantitiesPanel: setPane(right.panes, "quantities"),
    setToolbar: (el) => top.replaceChildren(el),
  };
}
