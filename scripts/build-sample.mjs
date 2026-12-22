// A small, deterministic IFC4 fixture. Every visible part belongs to a real
// selectable product with a spatial container, finish and base quantities.
import { IfcImporter } from "@thatopen/fragments";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const lines = [];
function entity(name, ...args) {
  const id = "#" + (lines.length + 1);
  lines.push(id + "=" + name + "(" + args.join(",") + ");");
  return id;
}
const guid = () => "'" + (lines.length + 1).toString().padStart(22, "0") + "'";
const quote = (s) => "'" + s + "'";
const real = (n) => Number(n).toFixed(4);
const list = (a) => "(" + a.join(",") + ")";
const point = (...xyz) => entity("IFCCARTESIANPOINT", list(xyz.map(real)));
const axis = (x, y, z) => entity("IFCAXIS2PLACEMENT3D", point(x, y, z), "$", "$");
const zero = axis(0, 0, 0);
const up = entity("IFCDIRECTION", "(0.,0.,1.)");
const context = entity("IFCGEOMETRICREPRESENTATIONCONTEXT", "$", "'Model'", 3, "1.E-5", zero, "$");
const units = entity(
  "IFCUNITASSIGNMENT",
  list(
    ["LENGTH", "AREA", "VOLUME"].map((u, i) =>
      entity(
        "IFCSIUNIT",
        "*",
        "." + u + "UNIT.",
        "$",
        [".METRE.", ".SQUARE_METRE.", ".CUBIC_METRE."][i],
      ),
    ),
  ),
);
const project = entity(
  "IFCPROJECT",
  guid(),
  "$",
  "'Terrace House'",
  "$",
  "$",
  "$",
  "$",
  list([context]),
  units,
);
const placement = (z = 0) => entity("IFCLOCALPLACEMENT", "$", axis(0, 0, z));
const site = entity(
  "IFCSITE",
  guid(),
  "$",
  "'Garden court'",
  "$",
  "$",
  placement(),
  "$",
  "$",
  ".ELEMENT.",
  "(38,43,12,0)", // Lisbon, so the sun study has a real place
  "(-9,-8,-24,0)",
  "$",
  "$",
  "$",
);
const building = entity(
  "IFCBUILDING",
  guid(),
  "$",
  "'Terrace House'",
  "$",
  "$",
  placement(),
  "$",
  "$",
  ".ELEMENT.",
  "$",
  "$",
  "$",
);
const contains = (parent, children) =>
  entity("IFCRELAGGREGATES", guid(), "$", "$", "$", parent, list(children));
contains(project, [site]);
contains(site, [building]);
const palette = {
  limestone: "f4f1e9",
  concrete: "c1bfb9",
  joint: "5d6267",
  bronze: "373732",
  glass: "648290",
  shade: "385161",
  oak: "c48249",
  cedar: "9a5431",
  teak: "bf865c",
  stone: "868783",
  path: "dfdcd5",
  lawn: "829360",
  leaves: "608046",
  hedge: "365939",
  sage: "98ac62",
  frame: "273844",
  water: "55afbf",
  coping: "ffffff",
};
// Clear panes, so the furnished rooms show and glow after dark.
const transparency = { glass: "0.68", shade: "0.55" };
const styles = {};
for (const [name, hex] of Object.entries(palette)) {
  const color = entity(
    "IFCCOLOURRGB",
    "$",
    ...hex.match(/../g).map((c) => real(parseInt(c, 16) / 255)),
  );
  const surface = entity("IFCSURFACESTYLESHADING", color, transparency[name] ?? "0.");
  styles[name] = entity("IFCSURFACESTYLE", quote(name), ".BOTH.", list([surface]));
}
const profilePlane = entity("IFCAXIS2PLACEMENT2D", point(0, 0), "$");
let products,
  elevation,
  serial = 0;
const levels = [];
function level(name, z, draw) {
  elevation = z;
  products = [];
  const id = entity(
    "IFCBUILDINGSTOREY",
    guid(),
    "$",
    quote(name),
    "$",
    "$",
    placement(z),
    "$",
    "$",
    ".ELEMENT.",
    real(z),
  );
  levels.push(id);
  draw();
  entity("IFCRELCONTAINEDINSPATIALSTRUCTURE", guid(), "$", "$", "$", list(products), id);
}
function box(x, y, z, w, d, h, finish) {
  return { x, y, z, w, d, h, finish };
}
function item(kind, type, ...boxes) {
  const solids = boxes.map(({ x, y, z, w, d, h, finish }) => {
    const rect = entity("IFCRECTANGLEPROFILEDEF", ".AREA.", "$", profilePlane, real(w), real(d));
    const solid = entity(
      "IFCEXTRUDEDAREASOLID",
      rect,
      axis(x + w / 2, y + d / 2, z - elevation),
      up,
      real(h),
    );
    entity("IFCSTYLEDITEM", solid, list([styles[finish]]), "$");
    return solid;
  });
  const rep = entity("IFCSHAPEREPRESENTATION", context, "'Body'", "'SweptSolid'", list(solids));
  const shape = entity("IFCPRODUCTDEFINITIONSHAPE", "$", "$", list([rep]));
  const first = boxes[0];
  const extra =
    kind === "WINDOW" || kind === "DOOR"
      ? [real(first.h), real(first.w), ".NOTDEFINED.", ".NOTDEFINED.", "$"]
      : [".NOTDEFINED."];
  const product = entity(
    "IFC" + kind,
    guid(),
    "$",
    quote(type + " " + String(++serial).padStart(3, "0")),
    "$",
    quote(type),
    placement(elevation),
    shape,
    quote(String(serial)),
    ...extra,
  );
  products.push(product);
  function define(set) {
    entity("IFCRELDEFINESBYPROPERTIES", guid(), "$", "$", "$", list([product]), set);
  }
  const area = ["SLAB", "ROOF", "COVERING"].includes(kind)
    ? first.w * first.d
    : Math.max(first.w, first.d) * first.h;
  const volume = boxes.reduce((sum, b) => sum + b.w * b.d * b.h, 0);
  const quantities = [
    entity("IFCQUANTITYAREA", "'GrossArea'", "$", "$", real(area), "$"),
    entity("IFCQUANTITYVOLUME", "'GrossVolume'", "$", "$", real(volume), "$"),
  ];
  define(entity("IFCELEMENTQUANTITY", guid(), "$", "'BaseQuantities'", "$", "$", list(quantities)));
  const finish = entity(
    "IFCPROPERTYSINGLEVALUE",
    "'Finish'",
    "$",
    "IFCLABEL(" + quote(first.finish) + ")",
    "$",
  );
  define(entity("IFCPROPERTYSET", guid(), "$", "'Specification'", "$", list([finish])));
}
const array = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
function bed(x, y, z, w, d) {
  item(
    "BUILDINGELEMENTPROXY",
    "Terrace planter",
    box(x, y, z, w, d, 0.48, "concrete"),
    ...array(Math.ceil(w / 0.45), (i) =>
      box(
        x + i * 0.45 + 0.04,
        y + 0.06,
        z + 0.48,
        0.43,
        d - 0.12,
        0.25 + 0.23 * Math.sin(i * 7) ** 2,
        ["hedge", "leaves", "sage"][i % 3],
      ),
    ),
  );
}
function fins(x, y, z, n, h) {
  item(
    "MEMBER",
    "Oak sun screen",
    ...array(n, (i) => box(x + i * 0.25, y, z, 0.105, 0.32, h, i % 4 === 0 ? "cedar" : "oak")),
  );
}
function railing(x, y, z, w, side = false) {
  const bar = (i, a, b, h, finish) =>
    side ? box(x, y + i, z + a, 0.055, b, h, finish) : box(x + i, y, z + a, b, 0.055, h, finish);
  item(
    "RAILING",
    "Steel balustrade",
    bar(0, 1.01, w, 0.055, "frame"),
    bar(0, 0.09, w, 0.04, "frame"),
    ...array(Math.round(w / 0.17), (i) => bar(i * 0.17, 0, 0.023, 1.02, "frame")),
  );
}
function windows(x, y, z, n, width, side = false) {
  const w = width / n;
  for (let i = 0; i < n; i++) {
    const b = (u, v, a, l, t, h, f) =>
      side
        ? box(x + v, y + i * w + u, z + a, t, l, h, f)
        : box(x + i * w + u, y + v, z + a, l, t, h, f);
    item(
      i === 1 && !side ? "DOOR" : "WINDOW",
      i === 1 && !side ? "Sliding door" : "Full height glazing",
      b(0, 0, 0, w, 0.08, 3.12, i % 3 ? "glass" : "shade"),
      b(0, -0.05, 0, 0.075, 0.2, 3.12, "frame"),
      b(0, -0.05, 2.62, w, 0.2, 0.055, "frame"),
      b(0, -0.05, 0, w, 0.2, 0.09, "frame"),
      b(0, -0.05, 3.02, w, 0.2, 0.1, "frame"),
    );
  }
}
function siteWork() {
  item(
    "SLAB",
    "Garden plinth",
    box(-2, -3, -0.42, 25, 18, 0.32, "concrete"),
    box(-2, -3, -0.1, 25, 18, 0.11, "path"),
  );
  for (const x of [-1.8, 13.6])
    item("COVERING", "Planting strip", box(x, -2.8, 0.01, 9.2, 2.4, 0.09, "lawn"));
  for (let i = 0; i < 5; i++)
    item("SLAB", "Entry tread", box(7.7, -2.8 + i * 0.54, 0, 5.5, 0.52, 0.08 + i * 0.06, "stone"));
  for (const x of [-1.4, 14.8]) bed(x, -0.97, 0.11, 7.2, 0.55);
  for (const y of [1, 5, 9]) bed(21.6, y, 0, 0.9, 3.7);
}
for (let i = 0; i < 5; i++) {
  const z = i * 3.6;
  const left = i === 4 ? 4 : 0,
    right = i === 4 ? 18 : 21,
    front = i === 4 ? 2.4 : 0;
  const w = right - left;
  function floor() {
    if (i === 0) siteWork();
    item(
      "SLAB",
      "Post-tensioned slab",
      box(0, 0, z, 21, 13, 0.39, "limestone"),
      box(0.1, 0.1, z + 0.39, 20.8, 12.8, 0.09, "concrete"),
    );
    const a = z + 0.48;
    // Two apartments per floor. Partition walls leave door openings so
    // clipping the storey also exercises disconnected profiles.
    for (const x of [left + 1.18, left + w * 0.5 + 0.18]) {
      const width = w * 0.5 - 2;
      const start = front + 2.26;
      const cross = front + 6.2;
      item("COVERING", "Oak flooring", box(x, start, a, width, 9.65 - front, 0.025, "path"));
      item(
        "WALL",
        "Bedroom partition",
        box(x, cross, a, width * 0.44, 0.16, 3.12, "limestone"),
        box(x + width * 0.44 + 1, cross, a, width * 0.56 - 1, 0.16, 3.12, "limestone"),
        box(x + width * 0.44, cross, a + 2.1, 1, 0.16, 1.02, "limestone"),
      );
      item(
        "WALL",
        "Bathroom partition",
        box(x + width * 0.58, cross + 0.16, a, 0.16, 1, 3.12, "limestone"),
        box(
          x + width * 0.58,
          cross + 2.15,
          a,
          0.16,
          Math.max(0.46, 9.6 - cross),
          3.12,
          "limestone",
        ),
      );
      item(
        "FURNISHINGELEMENT",
        "Double bed",
        box(x + 0.42, 9.45, a + 0.04, 1.95, 2.28, 0.36, "oak"),
        box(x + 0.46, 9.49, a + 0.4, 1.87, 2.2, 0.18, "coping"),
        box(x + 0.46, 9.49, a + 0.58, 1.87, 1.54, 0.1, "glass"),
        ...array(2, (k) =>
          box(x + 0.53 + k * 0.92, 11.16, a + 0.58, 0.79, 0.43, 0.15, "limestone"),
        ),
      );
      item(
        "FURNISHINGELEMENT",
        "Dining table",
        box(x + 0.7, start + 1.25, a + 0.81, 1.93, 0.86, 0.1, "teak"),
        ...array(4, (k) =>
          box(
            x + 0.94 + (k % 2) * 0.91,
            start + 0.73 + Math.floor(k / 2) * 1.43,
            a + 0.08,
            0.47,
            0.46,
            0.45,
            "oak",
          ),
        ),
      );
      item(
        "FURNISHINGELEMENT",
        "Kitchen counter",
        box(x + width - 0.84, start + 0.23, a + 0.03, 0.8, 3.22, 0.9, "teak"),
        box(x + width - 0.87, start + 0.2, a + 0.93, 0.86, 3.28, 0.08, "coping"),
        box(x + width - 0.76, start + 0.6, a + 1.01, 0.61, 0.7, 0.03, "stone"),
      );
    }
    windows(left + 0.8, front + 1.65, a, i === 4 ? 8 : 12, w - 1.6);
    windows(right - 0.85, front + 1.67, a, 7, 10.6 - front, true);
    windows(left + 0.82, 12.25, a, 10, w - 1.64);
    item(
      "WALL",
      "Service core",
      box(left + 0.56, front + 1.6, a, 0.25, 10.8 - front, 3.12, "concrete"),
    );
    for (const x of [left + 1, left + w * 0.5, right - 1.6]) {
      item("WALL", "Apartment partition", box(x, front + 2, a, 0.15, 9 - front, 3.12, "path"));
      for (const y of [front + 1.95, 11.65])
        item("COLUMN", "Concrete column", box(x, y, a, 0.35, 0.35, 3.12, "limestone"));
    }
    for (const x of [left + 0.13, right - 0.57])
      item("COLUMN", "Facade pier", box(x, front + 0.14, a, 0.44, 1.6, 3.12, "limestone"));
    if (i === 0) {
      for (const x of [1.2, 5.4, 14.7, 18.9])
        item("COLUMN", "Portico column", box(x, 0.54, a, 0.45, 0.45, 3.12, "concrete"));
      fins(1.9, 0.8, a, 13, 3.12);
      fins(15.6, 0.8, a, 12, 3.12);
    } else {
      const end = i === 4 ? 4.65 : i % 2 === 1 ? 1 : 14;
      fins(end, front + 0.23, a, i === 4 ? 12 : 22, 3.12);
      const start = i === 4 ? 8 : i % 2 === 1 ? 6.6 : 0.65;
      const len = i === 4 ? 9.3 : 13.1;
      railing(start, front + 0.25, a, len);
      bed(start + 0.2, front + 0.38, a, 3.65, 0.72);
      if (i !== 4) bed(start + len - 4.2, front + 0.38, a, 3.65, 0.72);
      railing(right - 0.24, front + 1.76, a, 10.5 - front, true);
    }
    item(
      "WALL",
      "Oak cladding",
      box(right - 0.63, 8.35, a, 0.54, 3.9, 3.12, "cedar"),
      ...array(16, (k) => box(right - 0.08, 8.36 + k * 0.24, a, 0.14, 0.12, 3.12, "oak")),
    );
    for (const x of [left + 0.2, right - 0.75])
      item("WALL", "Stone return", box(x, 12.26, a, 0.55, 0.66, 3.12, "limestone"));
    if (i === 4) {
      railing(0.24, 0.25, z + 0.39, 20.5);
      railing(20.75, 0.27, z + 0.39, 12.4, true);
      for (const x of [1, 13]) bed(x, 0.55, z + 0.39, 6.3, 1.12);
      item(
        "BEAM",
        "Cedar pergola",
        ...array(13, (k) => box(10 + k * 0.55, 0.6, a + 2.89, 0.18, 2.45, 0.23, "oak")),
      );
    }
  }
  level(i === 0 ? "Ground floor" : i === 4 ? "Penthouse" : "Level 0" + i, z, floor);
}
level("Roof", 18, () => {
  item(
    "ROOF",
    "Flat roof",
    box(3.7, 2.1, 18, 14.6, 10.9, 0.43, "limestone"),
    box(4, 2.4, 18.43, 14, 10.3, 0.08, "stone"),
  );
  for (const y of [2.1, 12.78])
    item("WALL", "Parapet", box(3.7, y, 18.43, 14.6, 0.22, 0.32, "coping"));
  for (const x of [3.7, 18.08])
    item("WALL", "Parapet", box(x, 2.32, 18.43, 0.22, 10.46, 0.32, "coping"));
  item(
    "WALL",
    "Lift overrun",
    box(5, 8, 18.45, 4, 3.6, 1.48, "concrete"),
    box(4.9, 7.9, 19.93, 4.2, 3.8, 0.18, "limestone"),
  );
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++)
      item(
        "PLATE",
        "Solar module",
        box(10 + i * 1.74, 7 + j * 1.42, 18.57, 1.64, 1.32, 0.14, "shade"),
      );
});
contains(building, levels);
const source = [
  "ISO-10303-21;",
  "HEADER;",
  "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
  "FILE_NAME('Terrace House.ifc','2026-01-01T00:00:00',('Studio'),('Studio'),'IFC4','BIM Viewer','');",
  "FILE_SCHEMA(('IFC4'));",
  "ENDSEC;",
  "DATA;",
  ...lines,
  "ENDSEC;",
  "END-ISO-10303-21;",
].join("\n");
if (process.argv.includes("--ifc")) {
  mkdirSync("models", { recursive: true });
  writeFileSync("models/terrace-test.ifc", source);
}
const converter = new IfcImporter();
converter.wasm = { path: resolve("node_modules/web-ifc") + sep, absolute: true };
converter.parseOnce = true;
const bytes = await converter.process({ bytes: new TextEncoder().encode(source) });
mkdirSync("public/wasm", { recursive: true });
writeFileSync("public/wasm/terrace.frag", bytes);
console.log("Sample ready:", serial, "products,", bytes.length, "bytes");
