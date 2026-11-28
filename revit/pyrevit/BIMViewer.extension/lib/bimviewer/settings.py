# -*- coding: utf-8 -*-
"""The button's one setting: which BIM Viewer address to open.

Empty (the default) means automatic: the viewer copy inside this extension
when it has been built (npm run build:revit), otherwise the development
server at DEV_SERVER_URL. Set an address to use another copy, e.g. a hosted
one later on.
"""
from pyrevit import script

DEV_SERVER_URL = "http://localhost:5173/"
_OPTION = "viewer_url"


def _config():
    return script.get_config("BIMViewer")


def viewer_url():
    value = _config().get_option(_OPTION, "")
    return (value or "").strip()


def set_viewer_url(value):
    config = _config()
    setattr(config, _OPTION, (value or "").strip())
    script.save_config()
