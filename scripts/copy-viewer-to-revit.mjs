// Copies the production build (dist/) into the pyRevit extension's `viewer`
// folder, so the Revit button can serve the viewer itself: no `npm run dev`
// needed and it works offline. Run via `npm run build:revit`.
import { cpSync, existsSync, rmSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const target = join(root, "revit", "pyrevit", "BIMViewer.extension", "viewer");

if (!existsSync(join(dist, "index.html"))) {
  console.error("[build:revit] dist/ is missing; run the build first.");
  process.exit(1);
}
for (const path of readdirSync(dist, { recursive: true })) {
  if (/\.(?:ifc|ifczip|rvt|rfa)$/i.test(path))
    throw new Error("Refusing to bundle project files in the Revit extension.");
}
rmSync(target, { recursive: true, force: true });
cpSync(dist, target, { recursive: true });
console.log(`[build:revit] copied the viewer into ${target}`);
