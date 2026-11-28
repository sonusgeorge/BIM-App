import * as BUI from "@thatopen/ui";
import type { FloorPlansApi } from "../../features/floorplans";

type ButtonEl = HTMLElement & { label: string; icon: string; active: boolean };

/** bim-button sets attributes in its constructor, so create it from markup. */
function makeButton(): ButtonEl {
  const host = document.createElement("div");
  host.innerHTML = "<bim-button></bim-button>";
  return host.firstElementChild as ButtonEl;
}

export function createPlansPanel(api: FloorPlansApi): HTMLElement {
  const panel = BUI.Component.create<HTMLElement>(() => {
    return BUI.html`
      <bim-panel label="Floor plans">
        <bim-panel-section label="Storeys">
          <div class="plans-list"></div>
        </bim-panel-section>
      </bim-panel>
    `;
  });

  const listEl = panel.querySelector<HTMLDivElement>(".plans-list")!;

  const render = () => {
    listEl.replaceChildren();
    const ids = [...api.views.list.keys()];
    if (ids.length === 0) {
      const empty = document.createElement("div");
      empty.textContent = "No floor plans available.";
      listEl.append(empty);
      return;
    }
    for (const id of ids) {
      const button = makeButton();
      button.label = id;
      button.active = api.activeId === id;
      button.addEventListener("click", () => api.open(id));
      listEl.append(button);
    }
    if (api.activeId !== null) {
      const exit = makeButton();
      exit.label = "Exit plan";
      exit.icon = "mdi:exit-to-app";
      exit.addEventListener("click", () => api.exit());
      listEl.append(exit);
    }
  };

  api.onChanged.add(render);
  render();
  return panel;
}
