import {
  type Catalog,
  type Part,
  categoryName,
  groupBy,
  matchesPart,
} from "../../features/catalog";
import { button, el, field } from "../icons";
import { run } from "../status";

export function explorer(
  host: HTMLElement,
  select: (parts: Part[]) => void,
  isolate: (parts: Part[]) => void,
  clear: () => void,
  changed: () => void,
) {
  const { wrap, input } = field("Search elements");
  const filter = el("div", "filter");
  const category = el("select"),
    level = el("select");
  category.ariaLabel = "Category";
  level.ariaLabel = "Storey";
  filter.append(category, level);
  filter.hidden = true;
  const row = el("div", "search-row");
  const filters = button("funnel-simple", "Filter elements", () => {
    filter.hidden = !filter.hidden;
    filters.setAttribute("aria-pressed", String(!filter.hidden));
  });
  row.append(wrap, filters);
  const list = el("div", "tree");
  host.append(row, filter, list);
  let data: Catalog | undefined;
  let hidden = new Set<number>(),
    selected = new Set<number>();
  const expanded = new Set<string>();
  function visibility(parts: Part[]) {
    const off = parts.every((p) => hidden.has(p.id));
    const b = button(
      off ? "eye-slash" : "eye",
      (off ? "Show " : "Hide ") + parts.length + " elements",
      () => {
        const model = data!.model;
        run(
          model
            .setVisible(
              parts.map((p) => p.id),
              off,
            )
            .then(() => {
              if (data?.model !== model) return;
              for (const p of parts)
                if (off) hidden.delete(p.id);
                else hidden.add(p.id);
              render();
              changed();
            }),
        );
      },
    );
    b.className = "eye" + (off ? " off" : "");
    return b;
  }
  function branch(
    parent: HTMLElement,
    key: string,
    name: string,
    glyph: string,
    parts: Part[],
    children?: (target: HTMLElement) => void,
  ) {
    const row = el("div", "branch");
    const open = expanded.has(key);
    if (children) {
      const expand = button(
        open ? "caret-down" : "caret-right",
        (open ? "Collapse " : "Expand ") + name,
        () => {
          if (open) expanded.delete(key);
          else expanded.add(key);
          render();
        },
      );
      expand.setAttribute("aria-expanded", String(open));
      expand.className = "expand";
      row.append(expand);
    }
    const pick = button(glyph, name, () => select(parts));
    pick.className = "pick";
    pick.append(el("span", "truncate", name));
    if (parts.length && parts.every((p) => selected.has(p.id))) row.classList.add("selected");
    row.append(pick);
    if (children || parts.length > 1) row.append(el("small", "", parts.length.toLocaleString()));
    row.append(visibility(parts));
    parent.append(row);
    if (open && children) {
      const nest = el("div", "nest");
      children(nest);
      parent.append(nest);
    }
  }
  function leaves(parent: HTMLElement, parts: Part[]) {
    let start = 0;
    function page() {
      for (const p of parts.slice(start, start + 70)) branch(parent, "", p.name, "cube", [p]);
      start += 70;
      if (start < parts.length) {
        const more = button(
          "plus",
          "Show more",
          () => {
            more.remove();
            page();
          },
          "Show more",
        );
        parent.append(more);
      }
    }
    page();
  }
  function render() {
    list.replaceChildren();
    if (!data) {
      list.append(el("p", "muted", "Drop an IFC file here or choose Open IFC."));
      return;
    }
    if (input.value.trim() || category.value || level.value) {
      filters.setAttribute("aria-pressed", "true");
      const matches = data.parts.filter((p) =>
        matchesPart(p, input.value, category.value, level.value),
      );
      const tools = el("div", "inline");
      const all = button(
        "selection-all",
        "Select matches",
        () => select(matches),
        "Select " + matches.length,
      );
      const solo = button(
        "cube-focus",
        "Isolate matches",
        () => {
          isolate(matches);
        },
        "Isolate",
      );
      solo.disabled = all.disabled = !matches.length;
      tools.append(
        all,
        solo,
        button("x", "Clear filters", () => {
          reset();
          clear();
          render();
        }),
      );
      list.append(tools);
      leaves(list, matches);
      if (!matches.length) list.append(el("p", "muted", "No elements match these filters."));
      return;
    }
    const header = el("div", "sub", "Storeys");
    header.append(el("span", "", String(data.levels.size - Number(data.levels.has("Unassigned")))));
    list.append(header);
    for (const [name, parts] of data.levels) {
      branch(list, "level:" + name, name, "stack-simple", parts, (nest) => {
        for (const [key, items] of groupBy(parts, (p) => p.category)) {
          branch(
            nest,
            JSON.stringify([name, key]),
            categoryName(key),
            "squares-four",
            items,
            (block) => leaves(block, items),
          );
        }
      });
    }
    const categories = el("div", "sub separated", "Categories");
    categories.append(el("span", "", String(data.categories.size)));
    list.append(categories);
    for (const [key, parts] of [...data.categories].sort((a, b) =>
      categoryName(a[0]).localeCompare(categoryName(b[0])),
    )) {
      const glyph =
        (
          {
            IFCCOLUMN: "columns",
            IFCDOOR: "door",
            IFCWALL: "wall",
            IFCSLAB: "stack",
            IFCWINDOW: "grid-four",
            IFCROOF: "house",
            IFCRAILING: "rows",
            IFCBEAM: "bounding-box",
            IFCPLATE: "square",
            IFCMEMBER: "columns",
          } as Record<string, string>
        )[key] || "cube";
      branch(list, key, categoryName(key), glyph, parts, (block) => leaves(block, parts));
    }
  }
  function reset() {
    input.value = category.value = level.value = "";
    filters.setAttribute("aria-pressed", "false");
    filter.hidden = true;
  }
  input.oninput = render;
  category.onchange = level.onchange = render;
  return {
    focus: () => input.focus(),
    set(next?: Catalog) {
      data = next;
      expanded.clear();
      hidden.clear();
      selected.clear();
      category.replaceChildren(new Option("All categories", ""));
      level.replaceChildren(new Option("All levels", ""));
      if (data) {
        for (const k of data.categories.keys()) category.add(new Option(categoryName(k), k));
        for (const k of data.levels.keys()) level.add(new Option(k, k));
      }
      reset();
      render();
    },
    selected(ids: Set<number>) {
      selected = ids;
      render();
    },
    async sync() {
      const current = data;
      if (!current) return;
      const visible = await current.model.getVisible(current.parts.map((p) => p.id));
      if (current !== data) return;
      hidden = new Set(current.parts.filter((_, i) => !visible[i]).map((p) => p.id));
      render();
    },
  };
}
