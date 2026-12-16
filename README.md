# BIM Viewer

Open IFC files in a browser and review them on your own computer. The viewer uses
That Open components, Fragments, Three.js, Web-IFC and TypeScript. No account,
cloud conversion service or hosted model database is required.

## Get started

On this Windows checkout, double-click **Open BIM Viewer.cmd** to launch the
last production build in your browser. Leave the terminal open while using it.
For a new checkout, install Node.js and run `npm ci` first.

The first page is **Terrace House**, a generated IFC4 example with six storeys.
Choose **Open IFC** or drop one or more IFC exports anywhere. The first successful
import replaces the sample. The model name at the top switches active models or
closes files. To return to the sample, close the models and use the same menu.

From Revit, use **BIM Viewer → Open in Viewer**. See [the pyRevit guide](revit/README.md).
The browser reads an IFC snapshot. Repeat the export after editing the Revit model.

## Try a review

1. Choose **Cutaway** and drag the height slider, or pick a level. The height is
   measured from the bottom of the loaded models. Use **Plans** for a top-down
   view cut 1.25 m above the storey elevation.
2. Click a storey, category or individual object in **Model**. Use its eye button
   for visibility. Search names, types, IFC categories, storeys and local IDs.
   In **Properties**, click a value to copy it, or use **Select same type**.
3. Open **Quantities** and enable **Selection only** for a floor or other subset.
   Filter the list, select a row to locate those elements, or download the
   filtered rows as an Excel-compatible CSV. Use **Show missing in 3D** to find
   items with neither area nor volume in the current scope.
4. Save camera positions in **Views** for the current session. Camera bookmarks
   do not restore visibility or cuts. The camera button saves a PNG of the 3D canvas,
   excluding interface overlays and HTML measurement labels.

| Key | Action |
| --- | --- |
| / | Focus search |
| F | Frame selection or model |
| H, I, A | Hide selection, isolate selection, show all |
| D, M | Measure distance or area. Double-click points and press Enter to finish an area |
| S | Section tool. Double-click a face and drag the arrow |
| Esc | Finish the active tool or clear the selection |
| Space, ? | Focus mode, keyboard help |

## Data and limitations

- The active file sets the explorer, measurements and quantity report. Reports
  stay separate across files to avoid adding mixed-unit values. Reopening a
  cached model checks its IFC unit declarations again.
- Quantities cover products with geometry. Areas and volumes come from exported
  IFC quantity sets, preferring net values. Different exporters can supply
  different area definitions. A dash means missing data. Partial sums are
  marked in the viewer. Check coverage before using a CSV for estimates.
- Conversion runs in a disposable worker. Converted geometry and data are cached
  in IndexedDB for the current browser origin. Clear site data to remove the cache.
  Revit can use a new local port on each launch, so its cache can be separate.
- The generated sample is bundled. Local project files in `public/models` are
  excluded from production builds. Keep real models out of source control.
  A URL with `?model=...` downloads a model from that address. Only open trusted links.

## Development

- `npm run dev` runs a local development server.
- `npm test` checks data processing, filtering, quantities, and tool logic.
- `python revit/test_server.py` tests local handoff and routing using Python 3.
- `npm run build` type-checks and builds the static site in `dist/`.
- `npm run build:revit` also replaces the generated viewer inside the pyRevit extension.
- `npm run icons` rebuilds the local Phosphor icon subset.
- `node scripts/build-sample.mjs --ifc` also writes a synthetic test IFC to
  `models/terrace-test.ifc` for import testing.

The app uses WebGL. During the build, the installed That Open libraries may
warn about optional WebGPU exports in the Three.js WebGL build.
