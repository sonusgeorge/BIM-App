# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

Phase 1 (core viewer) and Phase 2 (BIM data tools: sections, measurements,
floor plans, search & filter, quantities + CSV) implemented. Design specs:
`docs/superpowers/specs/2026-07-02-bim-viewer-design.md`,
`docs/superpowers/specs/2026-07-03-phase2-bim-data-tools-design.md`. Plans:
`docs/superpowers/plans/`.

Runtime gotchas (verified in-browser, keep these):
- No CDN at runtime: opentype.js is redirected to the npm copy in
  `vite.config.ts`, the fragments worker is bundled (`?url` import), icons are
  bundled (`npm run icons` regenerates `src/ui/icons.generated.ts`).
- Query model data on `fragments.core.onModelLoaded`, never on
  `fragments.list.onItemSet` (fires before the worker has the model).
- `bim-*` elements set attributes in their constructors: create them from
  markup (`innerHTML` / `BUI.Component.create`), not `document.createElement`.
- Measurement labels need `OBF.RendererWith2D`; the library appends its own
  metric suffix after `Measurement.valueFormatter`.
- `BUI.Manager.init("", false)`: the default fade-in hides every button until
  it animates, and IFC conversion blocks the main thread, so with `?model=`
  the toolbar stayed blank for the whole conversion.
- Floor plans: a plan camera's ortho width is NaN if the viewport had no size
  when the plan was created (hidden/minimised window); `floorplans.ts`
  rebuilds the frustum on open.
- Revit IFC2x3 exports leave ObjectType empty and name elements
  "Family:Type:<id>"; `itemTypeName` drops the id so Quantities groups by type.
- three is pinned to exactly 0.185.0 because `@thatopen/ui-obc` 3.4.5 has an
  exact peer pin on it.

Revit integration: `revit/pyrevit/BIMViewer.extension` (pyRevit button "Open
in Viewer": exports IFC, serves it on 127.0.0.1, opens the viewer with
`?model=<url>`; see `revit/README.md`). Its Python must stay valid IronPython
2.7 (no f-strings); `lib/bimviewer/server.py` is stdlib-only and testable with
plain Python 3. `npm run build:revit` copies `dist/` into the extension.
Revit's IFC exporter ignores `IFCExportOptions.ExportBaseQuantities`; the
named option `AddOption("ExportBaseQuantities", "true")` is what works
(verified in Revit 2027). Revit's `%TEMP%` is a per-session subfolder.
The owner uses Revit 2024 and 2027 with pyRevit, and builds each tool in
pyRevit first, then again in C#.

## Commands

- `npm run dev` — dev server
- `npm test` — Vitest unit tests (pure logic only; rendering is verified in-browser)
- `npm run build && npm run preview` — production build check

Test model: `models/school_str.ifc` (gitignored; re-download from
https://thatopen.github.io/engine_components/resources/ifc/school_str.ifc if missing).
Synthetic test models (metric/imperial, with Pset/Qto data) can be generated
with IfcOpenShell — see `scripts/make-test-model.py`.

## What this project is

A browser-based BIM (Building Information Modeling) viewer built on That Open
Company's open source stack:

- **Stack:** Vite + TypeScript, `web-ifc`, `@thatopen/fragments`,
  `@thatopen/components`, `@thatopen/ui` (Three.js underneath)
- **Architecture:** 100% client-side static web app. IFC files are parsed in the
  browser via WebAssembly and converted to the Fragments format; no backend, no
  accounts, no paid services. This zero-cost constraint is a hard requirement.
- **Structure:** `src/core/` (scene/camera/loading), `src/features/` (one
  folder per feature), `src/ui/` (layout/panels), `src/main.ts` (wiring)
- **Phases:** 1) core viewer (load IFC, navigate, model tree, properties,
  hide/isolate) → 2) sections, measurements, floor plans, search, quantities →
  3) free static deployment

## Working style

The repo owner does not code — they provide requirements and act as acceptance
tester; Claude implements everything. Explain BIM/web concepts in plain language
when decisions are needed. Test models are the owner's Revit models exported to
IFC (never commit model files; they may contain client data — the repo is public).
