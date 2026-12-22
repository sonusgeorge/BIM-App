import type { Catalog, Part } from "../features/catalog";
import { groupBy, categoryName } from "../features/catalog";
import { collectQuantities } from "../features/quantities";
import { getModelUnits } from "../core/units";
import type { Studio } from "../studio";
import { parse, type Command } from "../studio/ask";
import { clock, dayLength } from "../studio/sun";
import type { Suggestion } from "./ask";
import type { StudioUi } from "./studio";
import { run, showStatus } from "./status";

export interface CommandHooks {
  active: () => Catalog | undefined;
  studio: Studio;
  panels: StudioUi;
  select: (parts: Part[], zoom?: boolean) => Promise<void>;
  isolate: (parts: Part[]) => Promise<void>;
  hide: (parts: Part[]) => Promise<void>;
  xray: (parts: Part[]) => void;
  reset: () => void;
  fit: () => void;
  view: (name: Extract<Command, { do: "view" }>["name"]) => void;
  plan: (level?: string) => boolean;
  tool: (id: "length" | "area" | "section") => void;
  walk: (level?: string) => void;
  film: () => void;
  snapshot: () => void;
}

const count = (n: number) => n.toLocaleString();

/** Turns a typed request into something to offer, and to do. */
export function interpreter(hooks: CommandHooks) {
  const { studio, panels } = hooks;
  async function total(data: Catalog, parts: Part[], label: string, amount: "area" | "volume") {
    const report = await collectQuantities(data, new AbortController().signal, () => {});
    const wanted = new Set(parts.map((p) => p.id));
    const rows = report.rows.filter((r) => wanted.has(r.part.id));
    const known = rows.filter((r) => r[amount] !== null);
    if (!known.length) {
      showStatus("This file has no " + amount + " values for " + label + ".");
      return;
    }
    const sum = known.reduce((n, r) => n + r[amount]!, 0);
    const units = getModelUnits(data.model.modelId);
    // Quantities are in the file's own units, so label them; never convert.
    const text =
      sum.toLocaleString(undefined, { maximumFractionDigits: 1 }) +
      " " +
      (amount === "area" ? units.areaSymbol : units.volumeSymbol);
    const partial = known.length < rows.length ? ` (${count(known.length)} of ${count(rows.length)} have a value)` : "";
    showStatus(`${label[0].toUpperCase() + label.slice(1)}: ${text}${partial}`);
  }
  return {
    examples(): string[] {
      const data = hooks.active();
      if (!data) return [];
      const level = [...data.levels.keys()][Math.min(2, data.levels.size - 1)];
      const kind = [...groupBy(data.parts, (p) => p.category)].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
      return [
        level && kind ? `${categoryName(kind).toLowerCase()} on ${level}` : "",
        "sunset in december",
        "walk inside",
        "lift the floors apart",
        "colour by storey",
        "make a film",
      ].filter(Boolean);
    },
    answer(text: string): Suggestion | null {
      const data = hooks.active();
      if (!data) return null;
      const c = parse(text, data.parts, [...data.levels.keys()]);
      if (!c) return null;
      const plain = !studio.on || !studio.available;
      if (plain && ["time", "playday", "film", "build", "floors", "walk", "color"].includes(c.do)) return null;
      switch (c.do) {
        case "elements": {
          const n = count(c.parts.length);
          const verb = { select: "Select", isolate: "Isolate", hide: "Hide", xray: "X-ray", count: "Count" }[c.verb];
          if (c.verb === "count" && c.amount)
            return {
              glyph: "hash",
              text: `Total ${c.amount} of ${c.label}`,
              note: n + " elements",
              run: () => {
                run(hooks.select(c.parts));
                run(total(data, c.parts, c.label, c.amount!));
              },
            };
          return {
            glyph: { select: "cursor-click", isolate: "cube-focus", hide: "eye-slash", xray: "cube-transparent", count: "hash" }[c.verb],
            text: c.verb === "count" ? `${n} ${c.label}` : `${verb} ${c.label}`,
            note: c.verb === "count" ? "select them" : n + " found",
            run: () => {
              if (c.verb === "hide") run(hooks.hide(c.parts));
              else if (c.verb === "isolate") run(hooks.isolate(c.parts));
              else if (c.verb === "xray") hooks.xray(c.parts);
              else run(hooks.select(c.parts, true));
              showStatus(
                { select: "Selected ", isolate: "Showing only ", hide: "Hid ", xray: "X-ray: ", count: "" }[c.verb] + n + " " + c.label + ".",
              );
            },
          };
        }
        case "time": {
          const place = c.place ?? studio.place;
          const moment = { ...studio.moment, ...(c.month ? { month: c.month, day: c.day ?? 21 } : {}) };
          const light = dayLength(place, moment);
          const minutes =
            c.at === "sunrise"
              ? (light?.rise ?? 420) + 25
              : c.at === "sunset"
                ? (light?.set ?? 1140) - 35
                : c.at === "dusk"
                  ? (light?.set ?? 1140) + 32
                  : (c.minutes ?? (moment.minutes < 420 || moment.minutes > 1080 ? 900 : moment.minutes));
          const date = new Date(Date.UTC(moment.year, moment.month - 1, moment.day));
          return {
            glyph: "sun-horizon",
            text: `Show the light at ${clock(minutes)} on ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`,
            note: place.name.replace(" (from file)", ""),
            run: () => {
              panels.show("sun");
              studio.setMoment({ month: moment.month, day: moment.day }, place);
              const from = studio.moment.minutes;
              void studio.tween("day", from, minutes, 2200, (m) => studio.setMoment({ minutes: m }));
            },
          };
        }
        case "playday":
          return { glyph: "play", text: "Play a full day of sun", run: panels.playDay };
        case "build":
          return { glyph: "crane", text: "Replay the construction", run: panels.playBuild };
        case "film":
          return { glyph: "film-slate", text: "Make a presentation film", note: "38 seconds", run: hooks.film };
        case "floors":
          return c.open
            ? { glyph: "stack-simple", text: "Lift the floors apart", run: () => panels.show("floors") }
            : {
                glyph: "arrows-in",
                text: "Put the floors back together",
                run: () => {
                  panels.close();
                  void studio.spreadTo(0);
                },
              };
        case "walk":
          return {
            glyph: "person-simple-walk",
            text: c.level ? "Walk through " + c.level : "Walk through the building",
            run: () => hooks.walk(c.level),
          };
        case "color":
          return {
            glyph: "paint-brush",
            text: c.by ? "Colour by " + c.by : "Show the original colours",
            run: () => (c.by ? panels.lens(c.by) : panels.close()),
          };
        case "view":
          return { glyph: "cube", text: c.name + " view", run: () => hooks.view(c.name) };
        case "plan":
          return {
            glyph: "blueprint",
            text: "Open the plan" + (c.level ? " of " + c.level : ""),
            run: () => {
              if (!hooks.plan(c.level)) showStatus("This model has no plan for that floor.");
            },
          };
        case "tool":
          return {
            glyph: { length: "ruler", area: "polygon", section: "square-half" }[c.id],
            text: { length: "Measure a distance", area: "Measure an area", section: "Cut a section" }[c.id],
            run: () => hooks.tool(c.id),
          };
        case "fit":
          return { glyph: "corners-out", text: "Fit the building to the window", run: hooks.fit };
        case "snapshot":
          return { glyph: "camera", text: "Save this view as a picture", run: hooks.snapshot };
        case "reset":
          return { glyph: "arrows-clockwise", text: "Show everything again", run: hooks.reset };
      }
    },
  };
}
