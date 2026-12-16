"""Test the browser handoff on CPython without launching Revit."""
import os
import sys
import tempfile
import unittest
from urllib.parse import parse_qs, urlparse, urljoin
from urllib.error import HTTPError
from urllib.request import urlopen

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "pyrevit", "BIMViewer.extension", "lib"))
from bimviewer.server import ModelServer


class HandoffTest(unittest.TestCase):
    def test_only_current_export_is_available(self):
        with tempfile.TemporaryDirectory() as root:
            path = os.path.join(root, "My Office.ifc")
            for name in ("My Office.ifc", "index.html", "terrace.frag"):
                with open(os.path.join(root, name), "wb") as f:
                    f.write(b"model")
            server = ModelServer(path, root).start()
            try:
                link = server.viewer_link()
                relative = parse_qs(urlparse(link).query)["model"][0]
                self.assertEqual(urljoin(link, relative), server.model_url)
                with urlopen(server.model_url, timeout=4) as response:
                    self.assertEqual(response.read(), b"model")
                for target in ("models/My%20Office.ifc", "My%20Office.ifc"):
                    with self.assertRaises(HTTPError) as context:
                        urlopen(server.base_url + target, timeout=4)
                    self.assertEqual(context.exception.code, 404)
                with urlopen(server.base_url + "terrace.frag", timeout=4) as response:
                    self.assertEqual(response.status, 200)
            finally:
                server.stop()


if __name__ == "__main__":
    unittest.main()
