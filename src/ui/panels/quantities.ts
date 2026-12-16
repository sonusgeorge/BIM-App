import type { Catalog, Part } from "../../features/catalog";
import { categoryName } from "../../features/catalog";
import { getModelUnits } from "../../core/units";
import {
  collectQuantities,
  downloadCsv,
  reportFor,
  type QuantityReport,
  type ReportGroup,
} from "../../features/quantities";
import { toCsv } from "../../features/quantities/csv";
import { el, button, field } from "../icons";
import { failure } from "../status";

export function quantities(host: HTMLElement, select: (parts: Part[]) => void) {
  const reports = new WeakMap<Catalog, QuantityReport>();
  const { wrap, input } = field("Filter types or categories");
  const bar = el("div", "inline");
  const note = el("p", "muted");
  let scoped: QuantityReport | undefined;
  const audit = button(
    "warning-circle",
    "Select elements missing both quantities",
    () => {
      if (scoped) select(scoped.missingParts);
    },
    "Show missing in 3D",
  );
  audit.hidden = true;
  const list = el("div", "takeoff");
  let selection = new Set<number>();
  const scope = el("label", "scope");
  const only = el("input");
  only.type = "checkbox";
  only.onchange = () => render();
  const scopeText = el("span");
  scope.append(only, scopeText);
  let data: Catalog | undefined, job: AbortController | undefined;
  let visible: ReportGroup[] = [];
  const exportBtn = button(
    "download-simple",
    "Download filtered CSV",
    () => {
      if (data && visible.length)
        downloadCsv(
          data.model.modelId + "-quantities.csv",
          toCsv(visible, getModelUnits(data.model.modelId)),
        );
    },
    "Download CSV",
  );
  exportBtn.className = "primary";
  const refresh = button("arrows-clockwise", "Refresh quantities", () => {
    if (data) reports.delete(data);
    void compute();
  });
  bar.append(exportBtn, refresh);
  host.append(wrap, scope, bar, note, audit, list);
  const number = (n: number | null) =>
    n === null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  function render() {
    visible = [];
    audit.hidden = true;
    list.replaceChildren();
    exportBtn.disabled = true;
    refresh.disabled = !data || !!job;
    if (!data) {
      note.textContent = "Open a model to see quantities.";
      return;
    }
    const full = reports.get(data);
    if (!full) return;
    const report = (scoped = only.checked
      ? reportFor(full.rows.filter((row) => selection.has(row.part.id)))
      : full);
    const units = getModelUnits(data.model.modelId);
    const q = input.value.trim().toLowerCase();
    visible = report.groups.filter((g) =>
      (g.type + " " + g.category + " " + categoryName(g.category)).toLowerCase().includes(q),
    );
    exportBtn.disabled = !visible.length;
    note.textContent =
      data.model.modelId +
      " · " +
      visible.length +
      " types · " +
      visible.reduce((n, g) => n + g.count, 0).toLocaleString() +
      " elements. Select a type to highlight it.";
    audit.hidden = !report.missing;
    if (report.missing)
      note.textContent += " " + report.missing + " elements in this scope have no area or volume.";
    const head = el("div", "metric");
    head.append(
      el("span", "", "Count"),
      el("span", "", "Area (" + units.areaSymbol + ")"),
      el("span", "", "Vol. (" + units.volumeSymbol + ")"),
    );
    list.append(head);
    let start = 0;
    const page = () => {
      for (const g of visible.slice(start, start + 75)) {
        const b = el("button", "quantity");
        b.title = "Highlight " + g.type;
        b.onclick = () => select(g.parts);
        b.append(el("small", "", categoryName(g.category)), el("strong", "", g.type));
        const metrics = el("div", "metric");
        metrics.append(
          el("b", "", String(g.count)),
          el("span", "", number(g.area)),
          el("span", "", number(g.volume)),
        );
        b.append(metrics);
        if ((g.areas > 0 && g.areas < g.count) || (g.volumes > 0 && g.volumes < g.count)) {
          b.append(
            el(
              "small",
              "partial",
              "Partial totals · " + g.areas + " areas, " + g.volumes + " volumes",
            ),
          );
        }
        list.append(b);
      }
      start += 75;
      if (start < visible.length) {
        const more = button(
          "plus",
          "Show more",
          () => {
            more.remove();
            page();
          },
          "Show more",
        );
        list.append(more);
      }
    };
    page();
  }
  async function compute() {
    if (job || host.hidden) return;
    if (!data || reports.has(data)) {
      render();
      return;
    }
    const current = data;
    const controller = (job = new AbortController());
    render();
    note.textContent = "Reading quantities…";
    try {
      const report = await collectQuantities(current, controller.signal, (p) => {
        note.textContent = "Reading quantities… " + Math.round(p * 100) + "%";
      });
      if (!controller.signal.aborted) reports.set(current, report);
    } catch (error) {
      if (!controller.signal.aborted) {
        note.textContent = "Could not read quantities. Try Refresh.";
        failure(error);
      }
    } finally {
      if (job === controller) {
        job = undefined;
        render();
      }
    }
  }
  input.oninput = render;
  host.addEventListener("reveal", () => void compute());
  return {
    selection(ids: Set<number>) {
      selection = ids;
      only.disabled = !ids.size;
      if (!ids.size) only.checked = false;
      scopeText.textContent = ids.size
        ? "Selection only (" + ids.size.toLocaleString() + ")"
        : "Select elements to filter by selection";
      if (!host.hidden && !job && data && reports.has(data)) render();
    },
    set(next?: Catalog) {
      job?.abort();
      job = undefined;
      data = next;
      only.checked = false;
      input.value = "";
      note.textContent = "";
      render();
      void compute();
    },
  };
}
