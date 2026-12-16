# BIM Viewer for Revit (pyRevit)

A **BIM Viewer** tab in Revit with one button, **Open in Viewer**. It
exports the model to IFC and opens it in the BIM Viewer in your web browser,
so you never have to export and drag files by hand.

- In a **3D view**, only what is visible in that view is exported (hide
  links, furniture, etc. first if you don't want them). In any other view,
  the whole model is exported.
- The model is left unchanged (the export runs in a transaction that is
  rolled back), and nothing leaves your computer: the IFC is handed to the
  browser by a small server that only this PC can reach (127.0.0.1). It
  stops by itself after 30 minutes without use.
- Exports go to `%TEMP%\BIMViewer\`. The next export cleans up folders older than a day.
- Export settings: IFC2x3 Coordination View 2.0, base quantities on (for the
  Quantities tab), Revit and IFC common property sets on (for the
  Properties panel).

Works with pyRevit on Revit 2024 and newer (written for the default
IronPython engine; nothing to compile).

## Install (once)

1. Get this branch of BIM-App on your PC, then in the BIM-App folder run
   `npm install` and `npm run build:revit`. This copies the viewer into the
   extension, so the button works without starting anything (and offline).
   Run `npm run build:revit` again whenever the viewer is updated.
2. In Revit: **pyRevit** tab → **pyRevit** button (far left) → **Settings** →
   **Custom Extension Directories** → **Add folder** → choose
   `BIM-App\revit\pyrevit` → **Save Settings and Reload**.
3. A **BIM Viewer** tab appears with the **Open in Viewer** button.

Without step 1's build, the button opens the development viewer at
`http://127.0.0.1:5173/` instead, so `npm run dev` must be running.
**Shift+Click** the button to set another viewer address (for example a
hosted copy later on); leave it empty for automatic.

## What to check (acceptance test)

Please try each in **both Revit 2024 and Revit 2027**, and note the export
time and anything odd (pyRevit shows errors in its output window):

1. In a 3D view, click **Open in Viewer**: the browser opens and the model
   loads.
2. Hide something in that 3D view, click again: it is missing in the viewer.
3. From a floor plan view: the whole model is exported.
4. In the viewer, click an element: Revit parameters appear under
   Properties. The Quantities tab shows areas and volumes.
5. Revit's undo list has no "BIM Viewer" entry and the model isn't marked
   as changed.

## Verified in Revit

Checked in Revit 2027.3 (pyRevit 7.0) on the Snowdon Towers sample, by
running the button's export code directly in Revit:

- `ExportInternalRevitPropertySets`, `ExportIFCCommonPropertySets` and
  `VisibleElementsOfCurrentView` work (a cutaway 3D view exported 12.6 MB
  instead of 176 MB for the whole model).
- Base quantities need the named option `ExportBaseQuantities`; the
  `ExportBaseQuantities` property alone writes none.
- The model is not marked as changed after the export.
- Whole Snowdon model: about 3–4 minutes, 176 MB.

Still to check by clicking the button: that the server keeps running after
the click (`__persistentengine__`), and everything in Revit 2024.

## Files

```
pyrevit/BIMViewer.extension/
  BIM Viewer.tab/Viewer.panel/Open in Viewer.pushbutton/
    script.py      the button: export, start the server, open the browser
    config.py      Shift+Click settings
  lib/bimviewer/
    server.py      the 127.0.0.1 server (standard library; IronPython 2.7 and Python 3)
    settings.py    the saved viewer address
  viewer/          the built viewer (made by npm run build:revit; not in git)
```

Each handoff uses a fresh random model URL. Only the active export is available
under that route. The packaged viewer contains the generated Terrace House
sample and excludes local IFC exports. Use only trusted viewers in Shift+Click
settings, as the configured viewer receives the model URL.

The viewer side is the `?model=<link>` parameter (`src/core/remote.ts`),
which a future C# version of this add-in can use the same way.
