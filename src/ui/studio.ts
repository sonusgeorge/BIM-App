import * as THREE from "three";
import type { Catalog, Part } from "../features/catalog";
import { categoryName, groupBy } from "../features/catalog";
import type { Viewer } from "../core/viewer";
import { calm, type Studio } from "../studio";
import { clock, dayLength, places, sunAt } from "../studio/sun";
import { button, el, icon } from "./icons";
import type { Layout } from "./layout";
import { run } from "./status";
import { frame } from "../features/camera";

const months = "January February March April May June July August September October November December".split(" ");
export const lensColors = ["#3766ec", "#39bbaa", "#9468ea", "#f4ac48", "#ea7491", "#77b7eb", "#bac5d6"];
export type Lens = "category" | "storey" | "type";
const svg = (markup: string) => {
  const box = document.createElement("div");
  box.innerHTML = markup;
  return box.firstElementChild as SVGSVGElement;
};

export interface StudioUi {
  show(name: "sun" | "floors" | "build" | "colors" | null): void;
  lens(by: Lens | null): void;
  playDay(): void;
  playBuild(): void;
  close(): void;
}

export function studioPanels(
  ui: Layout,
  viewer: Viewer,
  studio: Studio,
  catalogs: () => Catalog[],
  hooks: {
    walk: () => void;
    film: () => void;
    select: (parts: Part[]) => void;
    endSlice: () => void;
  },
): StudioUi {
  const stage = ui.get("#stage");
  const bar = el("div", "hud studio-bar");
  const panel = el("section", "slice studio-panel");
  panel.hidden = true;
  ui.get(".top").after(bar);
  stage.append(panel);

  type Name = "sun" | "floors" | "build" | "colors";
  let shown: Name | null = null;
  const tabs = new Map<Name, HTMLButtonElement>();
  function show(name: Name | null) {
    if (name === shown) return;
    // Closed first: leaving changes the studio, which refreshes the open panel.
    const last = shown;
    shown = null;
    if (last) views[last].leave?.();
    shown = name;
    for (const [key, tab] of tabs) tab.setAttribute("aria-pressed", String(key === name));
    panel.hidden = !name;
    panel.dataset.view = name ?? "";
    if (!name) return;
    hooks.endSlice();
    panel.replaceChildren(views[name].node);
    views[name].sync();
  }
  const tab = (name: Name, glyph: string, label: string, title: string) => {
    const b = button(glyph, title, () => show(shown === name ? null : name));
    b.append(el("span", "", label));
    b.setAttribute("aria-pressed", "false");
    tabs.set(name, b);
    bar.append(b);
  };
  tab("sun", "sun-horizon", "Daylight", "Sun, shadows and time of day");
  tab("floors", "stack-simple", "Floors", "Lift the floors apart");
  tab("build", "crane", "Build", "Replay the construction");
  tab("colors", "paint-brush", "Colours", "Colour by storey, category or type");
  const walk = button("person-simple-walk", "Walk through the building (W)", hooks.walk);
  walk.append(el("span", "", "Walk"));
  const film = button("film-slate", "Make a presentation film", hooks.film);
  film.append(el("span", "", "Film"));
  bar.append(walk, film);
  function heading(text: string) {
    const row = el("div", "panel-head");
    row.append(el("h2", "", text), button("x", "Close " + text, () => show(null)));
    return row;
  }

  // Daylight -----------------------------------------------------------------
  let dayPlaying = false;
  function playDay() {
    show("sun");
    const from = studio.moment.minutes;
    if (dayPlaying) {
      studio.stop("day");
      return;
    }
    dayPlaying = true;
    views.sun.sync();
    void studio
      .tween("day", from, from + 1440, 16000, (m) => studio.setMoment({ minutes: m % 1440 }), (t) => t)
      .then(() => {
        dayPlaying = false;
        views.sun.sync();
      });
  }
  function sunPanel() {
    const node = el("div", "sun");
    const W = 260,
      H = 112,
      base = 78,
      scale = 0.72;
    const x = (m: number) => (m / 1440) * W;
    const y = (alt: number) => base - alt * scale;
    const sky = el("div", "sun-sky");
    const chart = svg(
      `<svg viewBox="0 0 ${W} ${H}" role="slider" tabindex="0" aria-label="Time of day" aria-valuemin="0" aria-valuemax="1440">
        <defs><clipPath id="sun-up"><rect width="${W}" height="${base}"/></clipPath>
        <clipPath id="sun-down"><rect y="${base}" width="${W}" height="${H - base}"/></clipPath></defs>
        <path class="path below" clip-path="url(#sun-down)"/><path class="path above" clip-path="url(#sun-up)"/>
        <line x2="${W}" y1="${base}" y2="${base}"/>
        <text class="rise" y="${base + 15}"/><text class="set" y="${base + 15}"/>
        <g class="disc"><circle r="17"/><circle r="8.5"/></g></svg>`,
    );
    const time = el("strong", "sun-time");
    const place = el("span", "sun-place");
    const top = el("div", "sun-top");
    const close = button("x", "Close daylight", () => show(null));
    top.append(time, place, close);
    sky.append(top, chart);
    const day = el("input");
    day.type = "range";
    day.min = "1";
    day.max = "365";
    day.ariaLabel = "Day of the year";
    const date = el("b");
    const dateRow = el("div", "panel-row");
    dateRow.append(el("span", "", "Date"), date);
    const seasons = el("div", "chips");
    for (const [label, m, d] of [
      ["Mar 20", 3, 20],
      ["Jun 21", 6, 21],
      ["Sep 22", 9, 22],
      ["Dec 21", 12, 21],
    ] as const) {
      const chip = button("sun", label, () => studio.setMoment({ month: m, day: d }), label);
      chip.querySelector("svg")!.remove();
      seasons.append(chip);
    }
    const where = el("select");
    where.ariaLabel = "Location";
    where.onchange = () => {
      const p = [studio.sitePlace, ...places].find((q) => q?.name === where.value);
      if (p) studio.setMoment({}, p);
    };
    const play = button("play", "Play a full day", playDay, "Play a full day");
    play.className = "wide";
    const follow = el("label", "scope");
    const follows = el("input");
    follows.type = "checkbox";
    follows.checked = localStorage.getItem("follow-sun") !== "no";
    follow.append(follows, el("span", "", "Dim the interface after dark"));
    follows.onchange = () => {
      localStorage.setItem("follow-sun", follows.checked ? "yes" : "no");
      theme();
    };
    const body = el("div", "sun-body");
    body.append(dateRow, day, seasons, where, play, follow);
    node.append(sky, body);

    const ofYear = (n: number) => new Date(Date.UTC(studio.moment.year, 0, n));
    day.oninput = () => {
      const d = ofYear(day.valueAsNumber);
      studio.setMoment({ month: d.getUTCMonth() + 1, day: d.getUTCDate() });
    };
    const drag = (e: PointerEvent) => {
      const r = chart.getBoundingClientRect();
      const m = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 1440, 0, 1439);
      studio.stop("day");
      studio.setMoment({ minutes: Math.round(m / 5) * 5 });
    };
    chart.onpointerdown = (e) => {
      chart.setPointerCapture(e.pointerId);
      drag(e);
      chart.onpointermove = drag;
    };
    chart.onpointerup = chart.onpointercancel = () => (chart.onpointermove = null);
    chart.onkeydown = (e) => {
      const step = { ArrowLeft: -10, ArrowRight: 10, PageDown: -60, PageUp: 60 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      studio.setMoment({ minutes: (studio.moment.minutes + step + 1440) % 1440 });
    };
    let drawn = "";
    const sync = () => {
      const { moment, sun } = studio;
      time.textContent = clock(moment.minutes);
      date.textContent = moment.day + " " + months[moment.month - 1];
      place.textContent =
        sun.altitude > 0 ? Math.round(sun.altitude) + "° above the horizon" : "Sun below the horizon";
      day.value = String(
        Math.round((Date.UTC(moment.year, moment.month - 1, moment.day) - Date.UTC(moment.year, 0, 1)) / 864e5) + 1,
      );
      const key = [studio.place.name, moment.month, moment.day].join();
      if (key !== drawn) {
        drawn = key;
        let d = "";
        for (let m = 0; m <= 1440; m += 20)
          d += (m ? "L" : "M") + x(m).toFixed(1) + " " + y(sunAt(studio.place, { ...moment, minutes: m }).altitude).toFixed(1);
        for (const p of chart.querySelectorAll("path.path")) p.setAttribute("d", d);
        const light = dayLength(studio.place, moment);
        for (const [cls, at, anchor] of [
          [".rise", light?.rise, "end"],
          [".set", light?.set, "start"],
        ] as const) {
          const label = chart.querySelector(cls)!;
          label.textContent = at == null ? "" : clock(at);
          label.setAttribute("x", String(x(at ?? 0) + (anchor === "end" ? -4 : 4)));
          label.setAttribute("text-anchor", anchor);
        }
        const options = [...(studio.sitePlace ? [studio.sitePlace] : []), ...places];
        where.replaceChildren(...options.map((p) => new Option(p.name, p.name)));
        where.value = studio.place.name;
      }
      chart
        .querySelector(".disc")!
        .setAttribute("transform", `translate(${x(moment.minutes)} ${y(sun.altitude)})`);
      chart.setAttribute("aria-valuenow", String(Math.round(moment.minutes)));
      chart.setAttribute("aria-valuetext", clock(moment.minutes));
      const { zenith, horizon } = studio.stage.skyline;
      sky.style.background = `linear-gradient(${zenith}, ${horizon} 78%)`;
      sky.classList.toggle("bright", sun.altitude > 9);
      play.innerHTML = icon(dayPlaying ? "pause" : "play");
      play.append(document.createTextNode(dayPlaying ? "Stop" : "Play a full day"));
    };
    return { node, sync, leave: () => studio.stop("day") };
  }

  // Floors -------------------------------------------------------------------
  const tags = el("div", "tags");
  stage.append(tags);
  let solo = -1;
  const inBand = (band: number) => {
    const names = new Set(studio.bands[band]?.names);
    return catalogs().flatMap((c) => c.parts.filter((p) => names.has(p.level)));
  };
  function setSolo(band: number) {
    solo = solo === band ? -1 : band;
    if (solo < 0) studio.focus(null);
    else {
      const names = new Set(studio.bands[solo].names);
      studio.focus((p) => names.has(p.level));
    }
    for (const [i, t] of [...tags.children].entries()) {
      t.classList.toggle("on", i === solo);
      t.classList.toggle("dim", solo >= 0 && i !== solo);
    }
  }
  let tagKey = "";
  function drawTags() {
    const visible = studio.on && studio.spread > 0.12 && !document.body.classList.contains("walking");
    tags.hidden = !visible;
    if (!visible) return;
    const key = studio.bands.map((b) => b.names[0]).join("|");
    if (key !== tagKey) {
      tagKey = key;
      tags.replaceChildren(
        ...studio.bands.map((b, i) => {
          const tag = button("stack-simple", "Show only " + b.names.join(", "), () => setSolo(i));
          tag.replaceChildren(
            el("span", "", b.names[0] ?? "Model"),
            el("small", "", inBand(i).length.toLocaleString()),
          );
          return tag;
        }),
      );
    }
    const camera = viewer.world.camera.three;
    const { box } = studio;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    const v = new THREE.Vector3();
    const lift = studio.spread * studio.storeyHeight * 1.5;
    let last = Infinity;
    studio.bands.forEach((band, i) => {
      let edge = -Infinity,
        at = 0;
      const next = studio.bands[i + 1]?.y ?? Math.max(band.y + 1, box.max.y);
      for (const X of [box.min.x, box.max.x])
        for (const Z of [box.min.z, box.max.z]) {
          v.set(X, (band.y + next) / 2 + lift * i, Z).project(camera);
          if (v.x > edge) [edge, at] = [v.x, v.y];
        }
      const px = Math.min(w - 170, ((edge + 1) / 2) * w + 30);
      const py = Math.min(last - 27, ((1 - at) / 2) * h);
      last = py;
      const tag = tags.children[i] as HTMLElement;
      tag.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(0, -50%)`;
      tag.style.opacity = String(Math.min(1, (studio.spread - 0.12) * 3));
    });
  }
  viewer.world.renderer!.onAfterUpdate.add(drawTags);
  const lift = async (value: number) => {
    const move = studio.spreadTo(value, 1700);
    // Follow the building as it grows, so nothing leaves the picture.
    const box = studio.box;
    box.max.y += value * studio.storeyHeight * 1.5 * Math.max(0, studio.bands.length - 1);
    run(frame(viewer, box));
    await move;
  };
  function floorsPanel() {
    const node = el("div", "panel-body");
    const slide = el("input");
    slide.type = "range";
    slide.min = "0";
    slide.max = "100";
    slide.ariaLabel = "Distance between floors";
    slide.oninput = () => {
      studio.stop("spread");
      studio.setSpread(slide.valueAsNumber / 100);
    };
    const act = button("arrows-out", "Lift apart", () => run(lift(studio.spread > 0.4 ? 0 : 1)), "Lift apart");
    act.className = "wide";
    node.append(
      heading("Floors"),
      slide,
      act,
      el("p", "muted", "Click a floor’s name to see it alone. The others turn to glass."),
    );
    const sync = () => {
      slide.value = String(Math.round(studio.spread * 100));
      const open = studio.spread > 0.4;
      act.innerHTML = icon(open ? "arrows-in" : "arrows-out");
      act.append(document.createTextNode(open ? "Put back together" : "Lift apart"));
    };
    return {
      node,
      sync: () => {
        sync();
        if (!node.dataset.opened) {
          node.dataset.opened = "yes";
          if (studio.spread === 0) run(lift(1));
        }
      },
      leave: () => {
        delete node.dataset.opened;
        if (solo >= 0) setSolo(solo);
        if (studio.spread > 0) run(lift(0));
      },
    };
  }

  // Build --------------------------------------------------------------------
  let building = false;
  function playBuild() {
    show("build");
    if (building) {
      studio.stop("build");
      return;
    }
    if (studio.built >= 0.995) studio.setBuilt(0);
    building = true;
    const length = THREE.MathUtils.clamp(7000 + studio.bands.length * 1100, 9000, 20000);
    void studio.buildTo(1, length * (1 - studio.built)).then(() => {
      building = false;
      views.build.sync();
    });
    views.build.sync();
  }
  function buildPanel() {
    const node = el("div", "panel-body");
    const slide = el("input");
    slide.type = "range";
    slide.min = "0";
    slide.max = "1000";
    slide.ariaLabel = "Construction progress";
    slide.oninput = () => {
      studio.stop("build");
      studio.setBuilt(slide.valueAsNumber / 1000);
    };
    const stats = el("div", "build-now");
    const count = el("strong"),
      floor = el("span");
    stats.append(count, floor);
    const play = button("play", "Play", playBuild, "Play");
    play.className = "wide";
    node.append(
      heading("Build"),
      stats,
      slide,
      play,
      el("p", "muted", "Order is estimated from floor and element type, not from a programme."),
    );
    return {
      node,
      sync: () => {
        const { placed, total, floor: now } = studio.progress();
        count.textContent = placed.toLocaleString();
        floor.textContent =
          "of " + total.toLocaleString() + " elements" + (studio.built < 1 && now ? ", now on " + now : "");
        slide.value = String(Math.round(studio.built * 1000));
        play.innerHTML = icon(building ? "pause" : "play");
        play.append(
          document.createTextNode(building ? "Pause" : studio.built >= 0.995 ? "Replay construction" : "Continue"),
        );
      },
      leave: () => {
        studio.stop("build");
        if (studio.built < 1) void studio.buildTo(1, 700);
      },
    };
  }

  // Colours ------------------------------------------------------------------
  let lensBy: Lens | null = null;
  function lens(by: Lens | null) {
    lensBy = by;
    if (by) {
      if (studio.focused) studio.focus(null);
      show("colors");
    }
    const parts = catalogs().flatMap((c) => c.parts);
    if (!by) studio.setPaint(null);
    else {
      const key = (p: Part) => (by === "storey" ? p.level : by === "type" ? p.type : p.category);
      const groups = [...groupBy(parts, key)];
      if (by !== "storey") groups.sort((a, b) => b[1].length - a[1].length);
      const colors = new Map<string, THREE.Color>();
      groups.forEach(([name], i) => {
        // Storeys have an order, so they get a ramp; kinds get distinct hues.
        const c =
          by === "storey"
            ? new THREE.Color().setHSL(0.47 + 0.34 * (i / Math.max(1, groups.length - 1)), 0.58, 0.58)
            : new THREE.Color(lensColors[Math.min(i, 6)]);
        colors.set(name, c);
      });
      studio.setPaint({ title: by, color: (p) => colors.get(key(p)) ?? null });
      legend.replaceChildren();
      const rows = by === "storey" ? groups : groups.slice(0, 6);
      const rest = groups.slice(rows.length).flatMap((g) => g[1]);
      for (const [name, list] of [...rows, ...(rest.length ? [["Everything else", rest] as const] : [])]) {
        const row = button("square", "Select " + name, () => hooks.select(list));
        row.className = "legend";
        const dot = el("span", "dot");
        dot.style.background = "#" + (colors.get(name) ?? new THREE.Color(lensColors[6])).getHexString();
        row.replaceChildren(
          dot,
          el("span", "truncate", by === "category" ? categoryName(name) : name),
          el("b", "", list.length.toLocaleString()),
        );
        legend.append(row);
      }
    }
    views.colors.sync();
  }
  const legend = el("div", "lens-legend");
  function colorsPanel() {
    const node = el("div", "panel-body");
    const pick = el("div", "chips");
    const list = el("div", "lens-legend");
    node.append(heading("Colours"), pick, list);
    const options: [Lens | null, string][] = [
      ["storey", "Storey"],
      ["category", "Category"],
      ["type", "Type"],
      [null, "Off"],
    ];
    for (const [by, label] of options) {
      const chip = button("square", "Colour by " + label.toLowerCase(), () => lens(by), label);
      chip.querySelector("svg")!.remove();
      pick.append(chip);
    }
    return {
      node,
      sync: () => {
        if (legend.parentElement !== node) list.replaceWith(legend);
        if (!node.dataset.opened) {
          node.dataset.opened = "yes";
          if (!lensBy) {
            lens("category");
            return;
          }
        }
        legend.hidden = !lensBy;
        [...pick.children].forEach((c, i) =>
          c.setAttribute("aria-pressed", String(options[i][0] === lensBy)),
        );
      },
      leave: () => {
        delete node.dataset.opened;
        lensBy = null;
        studio.setPaint(null);
      },
    };
  }

  const views: Record<Name, { node: HTMLElement; sync: () => void; leave?: () => void }> = {
    sun: sunPanel(),
    floors: floorsPanel(),
    build: buildPanel(),
    colors: colorsPanel(),
  };

  // The interface follows the sky --------------------------------------------
  let dark = false;
  function theme() {
    const want =
      localStorage.getItem("follow-sun") !== "no" && studio.on && studio.stage.night > 0.55;
    if (want === dark) return;
    dark = want;
    const root = document.documentElement;
    if (!calm.matches) {
      root.classList.add("dimming");
      setTimeout(() => root.classList.remove("dimming"), 800);
    }
    root.dataset.theme = dark ? "dark" : "light";
  }
  studio.onChanged.add(() => {
    theme();
    bar.hidden = !studio.on || !studio.available;
    if (bar.hidden && shown) show(null);
    if (shown) views[shown].sync();
  });
  bar.hidden = true;
  return { show, lens, playDay, playBuild, close: () => show(null) };
}
