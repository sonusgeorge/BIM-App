import * as BUI from "@thatopen/ui";
import * as OBC from "@thatopen/components";
import type { Viewer } from "../../core/viewer";
import { collectQuantities, downloadCsv, type QuantityReport } from "../../features/quantities";
import { toCsv } from "../../features/quantities/csv";
import { showStatus } from "../status";

export function createQuantitiesPanel(viewer: Viewer): HTMLElement {
  const panel = BUI.Component.create<HTMLElement>(() => {
    return BUI.html`
      <bim-panel label="Quantities">
        <bim-panel-section label="By element type">
          <div class="qty-actions">
            <bim-button class="qty-refresh" label="Refresh" icon="mdi:refresh"></bim-button>
            <bim-button class="qty-download" label="Download CSV" icon="mdi:download"></bim-button>
          </div>
          <div class="qty-table-host">Load a model to see quantities.</div>
          <div class="qty-footnote"></div>
        </bim-panel-section>
      </bim-panel>
    `;
  });

  const host = panel.querySelector<HTMLDivElement>(".qty-table-host")!;
  const footnote = panel.querySelector<HTMLDivElement>(".qty-footnote")!;
  const refreshBtn = panel.querySelector<HTMLElement>(".qty-refresh")!;
  const downloadBtn = panel.querySelector<HTMLElement>(".qty-download")!;

  let report: QuantityReport | null = null;

  const fmt = (value: number | null) =>
    value === null ? "—" : value.toFixed(2);

  const render = () => {
    if (!report || report.groups.length === 0) {
      host.textContent = "Load a model to see quantities.";
      footnote.textContent = "";
      return;
    }
    const table = document.createElement("table");
    table.className = "qty-table";
    table.innerHTML =
      `<thead><tr><th>Category</th><th>Type</th><th>Count</th>` +
      `<th>Area (${report.units.areaSymbol})</th>` +
      `<th>Volume (${report.units.volumeSymbol})</th></tr></thead>`;
    const tbody = document.createElement("tbody");
    for (const g of report.groups) {
      const tr = document.createElement("tr");
      for (const cell of [g.category, g.type, String(g.count), fmt(g.area), fmt(g.volume)]) {
        const td = document.createElement("td");
        td.textContent = cell;
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(tbody);
    host.replaceChildren(table);
    footnote.textContent =
      report.missing > 0
        ? `${report.missing} element(s) had no quantity data (shown as —).`
        : "";
  };

  const refresh = async () => {
    host.textContent = "Computing…";
    report = await collectQuantities(viewer);
    render();
  };

  refreshBtn.addEventListener("click", () => {
    refresh().catch((e) => {
      host.textContent = "Load a model to see quantities.";
      showStatus(e instanceof Error ? e.message : String(e), "error");
    });
  });
  downloadBtn.addEventListener("click", () => {
    if (!report || report.groups.length === 0) {
      showStatus("Nothing to export yet — load a model first.", "info");
      return;
    }
    downloadCsv(`${report.modelName}-quantities.csv`, toCsv(report.groups, report.units));
  });

  const fragments = viewer.components.get(OBC.FragmentsManager);
  // onModelLoaded: model data isn't queryable yet when list.onItemSet fires.
  fragments.core.onModelLoaded.add(() => {
    refresh().catch((error: unknown) => {
      host.textContent = "Couldn't compute quantities — try Refresh.";
      console.error("[bim-viewer] quantities failed:", error);
    });
  });
  fragments.list.onItemDeleted.add(() => {
    report = null;
    render();
  });

  return panel;
}
