import type { Part } from "../features/catalog";
import { places, type Place } from "./sun";

/**
 * Understands short plain-English requests without any service: it looks for
 * an action, a storey, a kind of element and leftover words to match against
 * names. Unknown requests return null rather than a guess.
 */
export type Verb = "select" | "isolate" | "hide" | "xray" | "count";
export type Command =
  | { do: "elements"; verb: Verb; parts: Part[]; label: string; amount?: "area" | "volume" }
  | {
      do: "time";
      at?: "sunrise" | "sunset" | "dusk";
      minutes?: number;
      month?: number;
      day?: number;
      place?: Place;
    }
  | { do: "playday" | "film" | "build" | "reset" | "fit" | "snapshot" }
  | { do: "floors"; open: boolean }
  | { do: "walk"; level?: string }
  | { do: "color"; by: "storey" | "category" | "type" | null }
  | { do: "view"; name: "Isometric" | "Front" | "Right" | "Back" | "Left" | "Top" }
  | { do: "plan"; level?: string }
  | { do: "tool"; id: "length" | "area" | "section" };

/** Everyday words for IFC categories. */
const kinds: [RegExp, string[], string][] = [
  [/\b(curtain walls?|curtain walling)\b/, ["IFCCURTAINWALL", "IFCPLATE", "IFCMEMBER"], "curtain walls"],
  [/\b(windows?|glazing|glass)\b/, ["IFCWINDOW"], "windows"],
  [/\b(doors?|doorways?)\b/, ["IFCDOOR"], "doors"],
  [/\b(walls?|partitions?)\b/, ["IFCWALL", "IFCWALLSTANDARDCASE"], "walls"],
  [/\b(slabs?|floor slabs?)\b/, ["IFCSLAB"], "slabs"],
  [/\b(columns?|pillars?|posts)\b/, ["IFCCOLUMN"], "columns"],
  [/\b(beams?|joists?|girders?)\b/, ["IFCBEAM"], "beams"],
  [/\b(structure|structural elements?|frame)\b/, ["IFCSLAB", "IFCCOLUMN", "IFCBEAM", "IFCFOOTING", "IFCPILE"], "structure"],
  [/\b(stairs?|staircases?|steps)\b/, ["IFCSTAIR", "IFCSTAIRFLIGHT"], "stairs"],
  [/\b(railings?|handrails?|balustrades?|guardrails?)\b/, ["IFCRAILING"], "railings"],
  [/\b(roofs?|roofing)\b/, ["IFCROOF"], "roofs"],
  [/\b(furniture|furnishings?)\b/, ["IFCFURNITURE", "IFCFURNISHINGELEMENT", "IFCSYSTEMFURNITUREELEMENT"], "furniture"],
  [/\b(ceilings?|coverings?|finishes)\b/, ["IFCCOVERING"], "coverings"],
  [/\b(footings?|foundations?|piles?)\b/, ["IFCFOOTING", "IFCPILE"], "foundations"],
  [/\b(plates?)\b/, ["IFCPLATE"], "plates"],
  [/\b(members?|mullions?)\b/, ["IFCMEMBER"], "members"],
  [/\b(ducts?)\b/, ["IFCDUCTSEGMENT", "IFCDUCTFITTING"], "ducts"],
  [/\b(pipes?|piping|plumbing)\b/, ["IFCPIPESEGMENT", "IFCPIPEFITTING", "IFCSANITARYTERMINAL"], "pipes"],
  [/\b(lifts?|elevators?)\b/, ["IFCTRANSPORTELEMENT"], "lifts"],
  [/\b(ramps?)\b/, ["IFCRAMP", "IFCRAMPFLIGHT"], "ramps"],
];
const filler =
  /\b(please|can you|could you|would you|show|me|find|select|pick|highlight|locate|where|is|are|was|the|a|an|all|any|every|everything|only|just|isolate|hide|remove|turn off|x-?ray|see through|how|many|much|count|number|total|of|in|on|at|from|with|there|do|does|we|have|i|want|to|see|area|volume|what|whats|which|list|give|elements?|items?|objects?|things?|made|and|floor|floors|level|storey|story|this|that|building|model|house|it|its|has)\b/g;
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ordinals: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
};

function findLevel(text: string, levels: string[]): { level?: string; rest: string } {
  const cut = (hit: string) => text.replace(hit, " ");
  for (const level of [...levels].sort((a, b) => b.length - a.length)) {
    const name = level.toLowerCase();
    // A storey called "Roof" must not swallow a request for roofs.
    if (name.length < 2) continue;
    const at = text.search(new RegExp(`(?<![a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`));
    if (at < 0) continue;
    const alone = kinds.some(([word]) => word.test(name));
    if (alone && !/\b(on|in|at|to)( the)? $/.test(text.slice(0, at))) continue;
    return { level, rest: cut(name) };
  }
  const has = (word: RegExp) => levels.find((l) => word.test(l.toLowerCase()));
  let m = /\b(ground|top|upper|basement|lowest)( floor| level| storey)\b|\bbasement\b/.exec(text);
  if (m) {
    const word = m[1] ?? "basement";
    const level =
      word === "ground"
        ? (has(/ground|\bgf\b|^(level )?0+\b|^l0?1\b/) ?? levels[0])
        : word === "basement" || word === "lowest"
          ? (has(/basement|cellar|\bb1\b/) ?? (word === "lowest" ? levels[0] : undefined))
          : levels[levels.length - 1];
    if (level) return { level, rest: cut(m[0]) };
  }
  m =
    /\b(?:level|floor|storey|story|l) ?0*(\d+)\b/.exec(text) ??
    /\b(\d+)(?:st|nd|rd|th) (?:level|floor|storey|story)\b/.exec(text) ??
    /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:level|floor|storey|story)\b/.exec(text);
  if (m) {
    const n = ordinals[m[1]] ?? Number(m[1]);
    const level = levels.find((l) => new RegExp(`(?<!\\d)0*${n}(?!\\d)`).test(l));
    if (level) return { level, rest: cut(m[0]) };
  }
  return { rest: text };
}

function findTime(text: string): Extract<Command, { do: "time" }> | null {
  const out: Extract<Command, { do: "time" }> = { do: "time" };
  let rest = text;
  let sure = false;
  const take = (pattern: RegExp) => {
    const m = pattern.exec(rest);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  const place = places.find((p) => rest.includes(p.name.toLowerCase()));
  if (place) {
    out.place = place;
    rest = rest.replace(place.name.toLowerCase(), " ");
    sure = true;
  }
  const m =
    take(/\b(\d{1,2})(?:st|nd|rd|th)?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/) ??
    take(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?(?: (\d{1,2})(?:st|nd|rd|th)?(?! ?(?:am|pm|:)))?\b/);
  if (m) {
    const [d, name] = /\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    out.month = months.indexOf(name) + 1;
    out.day = Math.min(31, Math.max(1, Number(d) || 21));
    sure = true;
  }
  for (const [word, month] of [
    [/\b(mid)?summer( solstice)?\b/, 6],
    [/\b(mid)?winter( solstice)?\b/, 12],
    [/\bspring\b/, 3],
    [/\b(autumn|fall)\b/, 9],
  ] as const)
    if (take(word)) {
      out.month = month;
      out.day = 21;
      sure = true;
    }
  const event = take(/\b(sunrise|dawn|sunset|golden hour|dusk|twilight|noon|midday|midnight|night|evening|morning|afternoon)\b/);
  if (event) {
    sure = true;
    const word = event[1];
    if (/sunrise|dawn/.test(word)) out.at = "sunrise";
    else if (/sunset|golden/.test(word)) out.at = "sunset";
    else if (/dusk|twilight|evening/.test(word)) out.at = "dusk";
    else out.minutes = { noon: 720, midday: 720, midnight: 0, night: 1350, morning: 540, afternoon: 930 }[word];
  }
  const t = take(/\b(\d{1,2})(?:[:.](\d{2}))? ?(am|pm)\b/) ?? take(/\b(\d{1,2}):(\d{2})\b/) ?? take(/\bat (\d{1,2})\b()/);
  if (t) {
    let h = Number(t[1]);
    if (t[3] === "pm" && h < 12) h += 12;
    if (t[3] === "am" && h === 12) h = 0;
    if (h < 24) {
      out.minutes = h * 60 + Number(t[2] || 0);
      delete out.at;
      sure = true;
    }
  }
  if (!sure) return null;
  // Anything left over means this was about something else.
  rest = rest
    .replace(/\b(sun|sunlight|light|lighting|shadows?|daylight|time|set|make|look|like|during|by|oclock|day|solstice|go|change|early|late|for|as)\b/g, " ")
    .replace(filler, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return rest ? null : out;
}

export function parse(input: string, parts: Part[], levels: string[]): Command | null {
  const text = input.toLowerCase().replace(/['’?!,]/g, "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const is = (pattern: RegExp) => pattern.test(text);

  if (is(/^(reset|start over|clear everything|show (all|everything)|unhide.*|back to normal|undo.*)$/)) return { do: "reset" };
  if (is(/\b(film|movie|video|presentation|trailer|cinematic)\b/)) return { do: "film" };
  if (is(/\b(screenshot|snapshot|save (an? )?(image|picture|view))\b/)) return { do: "snapshot" };
  if (is(/\b(play|whole|full|entire|through|time ?lapse)\b.*\bday\b|\bday\b.*\btime ?lapse\b|\bsun study\b/)) return { do: "playday" };
  if (is(/\b(construct|construction|build(?!ing)|built|assemble|erect)\b/)) return { do: "build" };
  if (is(/\b(explode|exploded|pull|take|lift|spread|separate|split)\b.*\b(floors?|levels?|storeys?|apart|building|it)\b|^explode/) && !is(/\blifts\b/))
    return { do: "floors", open: true };
  if (is(/\b(collapse|together|close|stack|lower)\b.*\b(floors?|levels?|storeys?|building|it|back)\b|\bback together\b|^collapse/))
    return { do: "floors", open: false };
  if (is(/\b(walk|go inside|step inside|enter|stand|tour|wander)\b/)) return { do: "walk", level: findLevel(text, levels).level };
  if (is(/\bcolou?r|\bpaint\b/)) {
    if (is(/\b(off|no|remove|original|real|clear|reset)\b/)) return { do: "color", by: null };
    return { do: "color", by: is(/storey|story|floor|level/) ? "storey" : is(/type|famil/) ? "type" : "category" };
  }
  if (is(/\bplan\b/)) return { do: "plan", level: findLevel(text, levels).level };
  if (is(/^(measure|measure (a )?(distance|length)|how (far|long|tall|high).*|ruler)$/)) return { do: "tool", id: "length" };
  if (is(/^measure (an? )?area$/)) return { do: "tool", id: "area" };
  if (is(/^((make|add|cut) (a )?)?(section|section plane|cut)$/)) return { do: "tool", id: "section" };
  const view = /^(?:show |go to |from )?(?:the )?(front|right|back|left|top|home|isometric)(?: view| side| elevation)?$/.exec(text);
  if (view) {
    const name = view[1] === "home" ? "Isometric" : view[1][0].toUpperCase() + view[1].slice(1);
    return { do: "view", name: name as "Front" };
  }
  if (is(/^(fit|zoom to fit|zoom (out|extents)|show the whole (building|model))$/)) return { do: "fit" };
  const time = findTime(text);
  if (time) return time;

  // Elements ---------------------------------------------------------------
  const verb: Verb = is(/\b(how many|count|number of|how much|total|area of|volume of|what is the (area|volume))\b/)
    ? "count"
    : is(/\b(hide|remove|turn off|without|no)\b/)
      ? "hide"
      : is(/\bx-?ray|see through|ghost\b/)
        ? "xray"
        : is(/\b(isolate|only|just)\b/)
          ? "isolate"
          : "select";
  const amount = is(/\bvolume\b/) ? "volume" : is(/\barea\b/) ? "area" : undefined;
  const { level, rest: noLevel } = findLevel(text, levels);
  let rest = noLevel;
  let names: string[] | null = null;
  let label = "";
  for (const [word, categories, name] of kinds) {
    if (!word.test(rest)) continue;
    if (!parts.some((p) => categories.includes(p.category))) continue;
    [names, label] = [categories, name];
    rest = rest.replace(word, " ");
    break;
  }
  const words = rest
    .replace(filler, " ")
    .replace(/\b(hide|without|no|ghost)\b/g, " ")
    .split(/[^a-z0-9.]+/)
    .filter(Boolean);
  if (!level && !names && !words.length) return null;
  const matches = (p: Part, word: string) => {
    const stem = word.length > 3 ? word.replace(/s$/, "") : word;
    return (p.name + " " + p.type + " " + p.category).toLowerCase().includes(stem);
  };
  const found = parts.filter(
    (p) =>
      p.category !== "IFCSPACE" &&
      (!level || p.level === level) &&
      (!names || names.includes(p.category)) &&
      words.every((w) => matches(p, w)),
  );
  if (!found.length) return null;
  const what = [words.join(" "), label || (words.length ? "" : "elements")].filter(Boolean).join(" ");
  return { do: "elements", verb, parts: found, amount, label: what + (level ? " on " + level : "") };
}
