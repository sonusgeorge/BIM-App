# -*- coding: utf-8 -*-
"""Export this model to IFC and open it in the BIM Viewer (web browser).

Click: export and open. Shift+Click: settings (viewer address).
If the active view is a 3D view, only what is visible in it is exported
(use it to leave out links, furniture, etc.); otherwise the whole model.
"""
# Keep this script's Python engine alive after the click, so the small local
# server that hands the IFC to the browser keeps running in the background.
__persistentengine__ = True

import os
import re
import shutil
import time

from pyrevit import DB, forms, revit, script

from bimviewer import settings
from bimviewer.server import ModelServer, is_reachable

output = script.get_output()
logger = script.get_logger()

EXPORT_ROOT = os.path.join(os.environ.get("TEMP", os.path.expanduser("~")), "BIMViewer")
KEEP_EXPORTS_SECONDS = 24 * 3600


def safe_file_name(title):
    """ASCII-only, Windows-safe IFC file name from the document title."""
    name = re.sub(r"\.(rvt|rfa)$", "", title, flags=re.IGNORECASE)
    name = re.sub(r"[^A-Za-z0-9 ._-]+", "_", name).strip(" ._") or "model"
    return name + ".ifc"


def clean_old_exports():
    """Removes exports older than a day so the temp folder doesn't grow."""
    if not os.path.isdir(EXPORT_ROOT):
        return
    now = time.time()
    for entry in os.listdir(EXPORT_ROOT):
        path = os.path.join(EXPORT_ROOT, entry)
        try:
            if os.path.isdir(path) and now - os.path.getmtime(path) > KEEP_EXPORTS_SECONDS:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            pass


def export_options(doc):
    options = DB.IFCExportOptions()
    # IFC2x3 Coordination View 2.0: Revit's most mature IFC export, and what
    # the viewer's IFC reader handles best.
    options.FileVersion = DB.IFCVersion.IFC2x3CV2
    # Area/volume quantity sets feed the viewer's Quantities tab. Revit's IFC
    # exporter ignores the ExportBaseQuantities property (verified in Revit
    # 2027: no IfcElementQuantity written); the named option is what it reads.
    options.ExportBaseQuantities = True
    options.AddOption("ExportBaseQuantities", "true")
    options.WallAndColumnSplitting = False
    options.SpaceBoundaryLevel = 0
    # Revit parameters (as property sets) and the standard IFC property sets,
    # so the Properties panel shows what you see in Revit.
    options.AddOption("ExportInternalRevitPropertySets", "true")
    options.AddOption("ExportIFCCommonPropertySets", "true")
    view = doc.ActiveView
    scope = "the whole model"
    if isinstance(view, DB.View3D) and not view.IsTemplate:
        options.FilterViewId = view.Id
        options.AddOption("VisibleElementsOfCurrentView", "true")
        scope = 'what is visible in the 3D view "{0}"'.format(view.Name)
    return options, scope


def export_ifc(doc, folder, file_name, options):
    """Runs Revit's IFC exporter. The export needs an open transaction; it is
    rolled back afterwards so the model itself is left unchanged."""
    transaction = DB.Transaction(doc, "BIM Viewer: export IFC")
    transaction.Start()
    try:
        doc.Export(folder, file_name, options)
    finally:
        transaction.RollBack()
    exported = [f for f in os.listdir(folder) if f.lower().endswith(".ifc")]
    if not exported:
        raise IOError("Revit finished but no IFC file was written.")
    return os.path.join(folder, exported[0])


def open_in_browser(url):
    from System.Diagnostics import Process, ProcessStartInfo

    info = ProcessStartInfo(url)
    info.UseShellExecute = True  # needed on Revit 2025+ (.NET 8/10)
    Process.Start(info)


def extension_viewer_dir():
    """The built viewer copied next to this extension (npm run build:revit)."""
    here = os.path.dirname(os.path.abspath(__file__))
    extension_root = os.path.abspath(os.path.join(here, "..", "..", ".."))
    return os.path.join(extension_root, "viewer")


def main():
    doc = revit.doc
    if doc is None or doc.IsFamilyDocument:
        forms.alert("Open a Revit project (not a family) first.", exitscript=True)

    viewer_url = settings.viewer_url()  # "" = automatic
    viewer_dir = extension_viewer_dir()
    has_local_viewer = os.path.isfile(os.path.join(viewer_dir, "index.html"))
    if not viewer_url and not has_local_viewer:
        viewer_url = settings.DEV_SERVER_URL
    if viewer_url and not is_reachable(viewer_url):
        forms.alert(
            "The BIM Viewer isn't running at {0}.\n\n"
            "Start it (in the BIM-App folder: npm run dev), or build the viewer "
            "into this extension once (npm run build:revit) so it works without "
            "starting anything. Shift+Click the button to change the address."
            .format(viewer_url),
            title="BIM Viewer",
            exitscript=True,
        )

    clean_old_exports()
    folder = os.path.join(EXPORT_ROOT, time.strftime("%Y%m%d-%H%M%S"))
    suffix = 1
    while os.path.exists(folder):  # two clicks in the same second
        suffix += 1
        folder = os.path.join(EXPORT_ROOT, time.strftime("%Y%m%d-%H%M%S") + "-" + str(suffix))
    os.makedirs(folder)
    options, scope = export_options(doc)
    file_name = safe_file_name(doc.Title)

    # Revit shows its own export progress in the status bar.
    started = time.time()
    ifc_path = export_ifc(doc, folder, file_name, options)
    size_mb = os.path.getsize(ifc_path) / (1024.0 * 1024.0)
    logger.info("Exported %s (%.1f MB) in %.0f s", ifc_path, size_mb, time.time() - started)

    server = ModelServer(ifc_path, viewer_dir=None if viewer_url else viewer_dir).start()
    link = server.viewer_link(viewer_url or None)
    open_in_browser(link)

    output.print_md(
        "**Opened in the BIM Viewer:** {0} ({1:.1f} MB), exported from {2}.\n\n"
        "The browser link keeps working while Revit is open (it stops after 30 "
        "minutes without use). After changing the model, click the button again.\n\n"
        "[Open the viewer again]({3})".format(file_name, size_mb, scope, link)
    )


try:
    main()
except SystemExit:
    raise
except Exception as error:  # show a readable message instead of a stack trace
    logger.error("BIM Viewer: %s", error)
    forms.alert(
        "Couldn't open the model in the BIM Viewer:\n\n{0}".format(error),
        title="BIM Viewer",
    )
