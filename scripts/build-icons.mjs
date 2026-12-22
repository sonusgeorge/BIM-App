// Only ship the Phosphor icons used by the viewer. No runtime network requests.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { icons, width } = JSON.parse(
  readFileSync(require.resolve("@iconify-json/ph/icons.json"), "utf8"),
);
const names = `cube cube-focus cube-transparent caret-down caret-right caret-left
 folder-open camera corners-out corners-in question keyboard sidebar-simple
 tree-structure buildings building office-chair stack stack-simple wall columns
 squares-four grid-four funnel-simple magnifying-glass x x-circle check check-circle
 mouse-simple cursor cursor-fill cursor-click hand-grabbing ruler bounding-box
 selection-all selection-background eye eye-slash eye-closed eraser scissors
 crosshair-simple compass arrows-out arrows-in arrows-clockwise plus minus sun moon
 bookmark-simple bookmark-simple-fill bookmark trash download-simple file-csv
 table chart-donut chart-bar sliders-horizontal copy rows list selection
 house line-segments polygon square-half split-vertical cube-focus
 door square hash info shield-check lock-simple
 path arrow-left arrow-right arrow-up arrow-down dots-three elevator blueprint
 map-trifold corners-out arrows-out-simple selection-plus circle-dashed
 circle-half warning-circle link-simple sun-horizon crane paint-brush
 person-simple-walk film-slate play pause map-pin sparkle stop record chats-circle steps`.split(/\s+/);
const out = {};
for (const name of names) {
  if (!icons[name]) {
    console.log("missing:", name);
    continue;
  }
  out[name] = icons[name].body;
}
writeFileSync(
  new URL("../src/ui/icons.generated.ts", import.meta.url),
  "// Generated Phosphor icons (MIT) via @iconify-json/ph.\nexport const size=" +
    width +
    ";\nexport const paths:Record<string,string>=" +
    JSON.stringify(out) +
    ";\n",
);
