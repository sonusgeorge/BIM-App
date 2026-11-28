import * as BUI from "@thatopen/ui";
import * as OBC from "@thatopen/components";
import type { Viewer } from "../../core/viewer";
import type { FinderApi } from "../../features/finder";
import { showStatus } from "../status";

export function createFinderSection(
  api: FinderApi,
  viewer: Viewer,
): HTMLElement {
  const section = BUI.Component.create<HTMLElement>(() => {
    return BUI.html`
      <bim-panel-section label="Search & filter">
        <bim-text-input class="finder-text" placeholder="Name contains…"
          debounce="300"></bim-text-input>
        <bim-dropdown class="finder-category" label="Category"></bim-dropdown>
        <bim-dropdown class="finder-storey" label="Storey"></bim-dropdown>
        <div class="finder-actions">
          <bim-button label="Search" icon="mdi:magnify"></bim-button>
          <bim-button label="Isolate" icon="mdi:filter"></bim-button>
          <bim-button label="Clear" icon="mdi:close"></bim-button>
        </div>
        <bim-label class="finder-result"></bim-label>
      </bim-panel-section>
    `;
  });

  const textEl = section.querySelector<BUI.TextInput>(".finder-text")!;
  const categoryEl = section.querySelector<BUI.Dropdown>(".finder-category")!;
  const storeyEl = section.querySelector<BUI.Dropdown>(".finder-storey")!;
  const resultEl = section.querySelector<HTMLElement>(".finder-result")!;
  const [searchBtn, isolateBtn, clearBtn] = [
    ...section.querySelectorAll("bim-button"),
  ];

  const fillDropdown = (dropdown: BUI.Dropdown, values: string[]) => {
    dropdown.replaceChildren();
    for (const value of values) {
      const option = document.createElement("bim-option");
      option.setAttribute("label", value);
      option.setAttribute("value", value);
      dropdown.append(option);
    }
  };

  const refreshOptions = async () => {
    fillDropdown(categoryEl, await api.getCategories());
    fillDropdown(storeyEl, await api.getStoreys());
  };
  const fragments = viewer.components.get(OBC.FragmentsManager);
  // onModelLoaded: model data isn't queryable yet when list.onItemSet fires.
  fragments.core.onModelLoaded.add(() => void refreshOptions());
  fragments.list.onItemDeleted.add(() => void refreshOptions());

  const selected = (dropdown: BUI.Dropdown): string | null => {
    const value = dropdown.value;
    if (Array.isArray(value)) return (value[0] as string) ?? null;
    return (value as string) || null;
  };

  const run = async () => {
    const count = await api.run(
      textEl.value,
      selected(categoryEl),
      selected(storeyEl),
    );
    resultEl.textContent = `${count} element${count === 1 ? "" : "s"} match`;
  };

  searchBtn.addEventListener("click", () => {
    run().catch((e) => showStatus(e instanceof Error ? e.message : String(e), "error"));
  });
  isolateBtn.addEventListener("click", () => {
    api.isolate().catch((e) => showStatus(e instanceof Error ? e.message : String(e), "error"));
  });
  clearBtn.addEventListener("click", () => {
    textEl.value = "";
    resultEl.textContent = "";
    api.clear().catch((e) => showStatus(e instanceof Error ? e.message : String(e), "error"));
  });

  return section;
}
