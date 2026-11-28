# -*- coding: utf-8 -*-
"""Shift+Click: choose which BIM Viewer address the button opens."""
from pyrevit import forms

from bimviewer import settings

current = settings.viewer_url()
value = forms.ask_for_string(
    default=current,
    prompt=(
        "BIM Viewer address. Leave empty for automatic: the viewer built into "
        "this extension if present, otherwise {0}".format(settings.DEV_SERVER_URL)
    ),
    title="BIM Viewer settings",
)
if value is not None:
    settings.set_viewer_url(value)
    forms.alert(
        "Saved. The button now opens: {0}".format(value.strip() or "automatic"),
        title="BIM Viewer",
    )
