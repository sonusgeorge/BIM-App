import * as BUI from "@thatopen/ui";
import type { ToolId } from "../features/tools";

export interface ToolbarHandlers {
  onOpenFile(file: File): void;
  onFit(): void;
  onHide(): void;
  onIsolate(): void;
  onShowAll(): void;
  onToggleSection(): void;
  onClearSections(): void;
  onToggleLength(): void;
  onToggleArea(): void;
  onClearMeasurements(): void;
}

export interface Toolbar {
  element: HTMLElement;
  setActiveTool(id: ToolId | null): void;
  setToolsEnabled(enabled: boolean): void;
}

export function createToolbar(handlers: ToolbarHandlers): Toolbar {
  const openFile = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".ifc";
    input.style.display = "none";
    document.body.append(input);
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) handlers.onOpenFile(file);
      input.remove();
    };
    input.click();
  };

  const element = BUI.Component.create<HTMLElement>(() => {
    return BUI.html`
      <bim-toolbar>
        <bim-toolbar-section label="File">
          <bim-button label="Open IFC" icon="mdi:folder-open"
            @click=${openFile}></bim-button>
        </bim-toolbar-section>
        <bim-toolbar-section label="View">
          <bim-button data-needs-model label="Fit" icon="mdi:fit-to-screen"
            @click=${() => handlers.onFit()}></bim-button>
          <bim-button data-needs-model label="Hide" icon="mdi:eye-off"
            @click=${() => handlers.onHide()}></bim-button>
          <bim-button data-needs-model label="Isolate" icon="mdi:filter"
            @click=${() => handlers.onIsolate()}></bim-button>
          <bim-button data-needs-model label="Show all" icon="mdi:eye"
            @click=${() => handlers.onShowAll()}></bim-button>
        </bim-toolbar-section>
        <bim-toolbar-section label="Section">
          <bim-button data-needs-model data-tool="section" label="Section"
            icon="mdi:knife" @click=${() => handlers.onToggleSection()}></bim-button>
          <bim-button data-needs-model label="Clear cuts" icon="mdi:delete-sweep"
            @click=${() => handlers.onClearSections()}></bim-button>
        </bim-toolbar-section>
        <bim-toolbar-section label="Measure">
          <bim-button data-needs-model data-tool="length" label="Distance"
            icon="mdi:ruler" @click=${() => handlers.onToggleLength()}></bim-button>
          <bim-button data-needs-model data-tool="area" label="Area"
            icon="mdi:ruler-square" @click=${() => handlers.onToggleArea()}></bim-button>
          <bim-button data-needs-model label="Clear" icon="mdi:eraser"
            @click=${() => handlers.onClearMeasurements()}></bim-button>
        </bim-toolbar-section>
      </bim-toolbar>
    `;
  });

  const setActiveTool = (id: ToolId | null) => {
    for (const button of element.querySelectorAll<
      HTMLElement & { active: boolean }
    >("bim-button[data-tool]")) {
      button.active = button.dataset.tool === id;
    }
  };

  const setToolsEnabled = (enabled: boolean) => {
    for (const button of element.querySelectorAll<
      HTMLElement & { disabled: boolean }
    >("bim-button[data-needs-model]")) {
      button.disabled = !enabled;
    }
  };
  setToolsEnabled(false);

  return { element, setActiveTool, setToolsEnabled };
}
