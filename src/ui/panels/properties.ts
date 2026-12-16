import type { ItemData } from "@thatopen/fragments";
import type { Catalog, Part } from "../../features/catalog";
import { attr, categoryName, groupBy } from "../../features/catalog";
import { getModelUnits } from "../../core/units";
import { button, el, field, icon } from "../icons";
import { run, showStatus } from "../status";

const colors = ["#3766ec", "#39bbaa", "#9468ea", "#f4ac48", "#ea7491", "#77b7eb", "#bac5d6"];

function details(host: HTMLElement, label: string, values: [string, string][]) {
  const block = el("details");
  block.open = true;
  block.append(el("summary", "", label));
  for (const [key, value] of values) {
    if (!value) continue;
    const pair = el("div", "pair");
    pair.append(el("span", "", key), el("b", "", value));
    pair.title = "Copy " + key;
    pair.onclick = () =>
      run(navigator.clipboard.writeText(value).then(() => showStatus("Copied " + key)));
    block.append(pair);
  }
  host.append(block);
}

function breakdown(host: HTMLElement, parts: Part[], select: (parts: Part[]) => void) {
  const sorted = [...groupBy(parts, (p) => p.category)].sort((a, b) => b[1].length - a[1].length);
  const groups = sorted.slice(0, 6);
  if (sorted.length > 6)
    groups.push(["Other categories", sorted.slice(6).flatMap((entry) => entry[1])]);
  if (!groups.length) return;
  const section = el("section", "breakdown");
  section.append(el("h3", "", "Element breakdown"));
  const donut = el("div", "donut");
  let offset = 0;
  donut.style.background =
    "conic-gradient(" +
    groups
      .map(([, rows], i) => {
        const start = offset;
        offset += (360 * rows.length) / parts.length;
        return (
          colors[i] +
          " " +
          start +
          "deg " +
          Math.max(start, offset - 1.8) +
          "deg,white 0 " +
          offset +
          "deg"
        );
      })
      .join(",") +
    ")";
  const total = el("div");
  total.append(el("strong", "", parts.length.toLocaleString()), el("span", "", "Elements"));
  donut.append(total);
  section.append(donut);
  groups.forEach(([key, rows], i) => {
    const line = el("button", "legend");
    const dot = el("span", "dot");
    dot.style.background = colors[i];
    line.append(
      dot,
      el("span", "truncate", categoryName(key)),
      el("b", "", rows.length.toLocaleString()),
      el("small", "", Math.round((rows.length / parts.length) * 100) + "%"),
    );
    line.title = "Select " + categoryName(key);
    line.onclick = () => select(rows);
    section.append(line);
  });
  host.append(section);
}

function itemSets(item: ItemData) {
  const groups: [string, [string, string][]][] = [];
  const seen = new Set<ItemData>();
  function walk(node: ItemData, depth: number) {
    if (seen.has(node) || depth > 5) return;
    seen.add(node);
    const rows: [string, string][] = [];
    for (const [key, value] of Object.entries(node)) {
      if (!Array.isArray(value)) {
        if (key === "_guid" && value?.value) rows.push(["GlobalId", String(value.value)]);
        if (!key.startsWith("_") && value?.value != null) rows.push([key, String(value.value)]);
        continue;
      }
      for (const child of value) {
        const name = attr(child, "Name");
        const field = Object.keys(child).find((k) => k.endsWith("Value"));
        if (name && field) rows.push([name, attr(child, field)]);
        else walk(child, depth + 1);
      }
    }
    if (rows.length)
      groups.push([
        depth ? attr(node, "Name") || attr(node, "_category") || "Related data" : "Attributes",
        rows,
      ]);
  }
  walk(item, 0);
  return groups.reverse();
}

export function inspector(host: HTMLElement, select: (parts: Part[]) => void, clear: () => void) {
  let version = 0;
  return async (data: Catalog | undefined, selection: Part[]) => {
    const token = ++version;
    host.replaceChildren();
    if (!data) {
      host.append(el("p", "muted", "Open an IFC to inspect its properties."));
      return;
    }
    const model = data.model.modelId;
    const title = el("div", "model-title");
    const mark = el("div", "mark");
    mark.innerHTML = icon(selection.length ? "cube-focus" : "buildings");
    const text = el("div");
    text.append(
      el(
        "h2",
        "",
        selection.length === 1
          ? selection[0].name
          : selection.length
            ? selection.length.toLocaleString() + " selected"
            : model,
      ),
      el(
        "span",
        "muted",
        selection.length === 1
          ? selection[0].category
          : selection.length
            ? model
            : "Model overview",
      ),
    );
    title.append(mark, text);
    if (selection.length) title.append(button("x", "Clear selection", clear));
    host.append(title);
    if (!selection.length) {
      const units = getModelUnits(model);
      details(host, "Model information", [
        ["Source", data.sample ? "Sample IFC" : model + ".ifc"],
        ["File size", data.size ? (data.size / 1048576).toFixed(2) + " MB" : ""],
        ["Storeys", String(data.levels.size - Number(data.levels.has("Unassigned")))],
        ["Categories", String(data.categories.size)],
        ["Units", units.system === "metric" ? "Metric" : "Imperial"],
      ]);
    }
    if (selection.length !== 1) {
      breakdown(host, selection.length ? selection : data.parts, select);
      return;
    }
    const part = selection[0];
    details(host, "Identity", [
      ["Storey", part.level],
      ["Type", part.type],
      ["Local ID", String(part.id)],
    ]);
    const similar = data.categories.get(part.category)?.filter((p) => p.type === part.type) ?? [];
    if (similar.length > 1 && part.type !== "(untyped)") {
      host.append(
        button(
          "selection-all",
          "Select same type",
          () => select(similar),
          "Select same type · " + similar.length,
        ),
      );
    }
    const { wrap, input } = field("Find a property");
    const sets = el("div");
    host.append(wrap, sets);
    const [item] = await data.model.getItemsData([part.id], {
      attributesDefault: true,
      relations: {
        IsDefinedBy: { attributes: true, relations: true },
        IsTypedBy: { attributes: true, relations: true },
        HasAssociations: { attributes: true, relations: true },
        DefinesOccurrence: { attributes: false, relations: false },
        DefinesType: { attributes: false, relations: false },
        AssociatedTo: { attributes: false, relations: false },
        Types: { attributes: false, relations: false },
      },
      relationsDefault: { attributes: false, relations: false },
    });
    if (token !== version || !item) return;
    const groups = itemSets(item);
    const render = () => {
      sets.replaceChildren();
      const query = input.value.toLowerCase();
      for (const [label, rows] of groups) {
        const matches = rows.filter((row) =>
          (label + " " + row.join(" ")).toLowerCase().includes(query),
        );
        if (matches.length) details(sets, label, matches);
      }
      if (!sets.childElementCount) sets.append(el("p", "muted", "No matching properties."));
    };
    input.oninput = render;
    render();
  };
}
