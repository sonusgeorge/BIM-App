# -*- coding: utf-8 -*-
"""A tiny web server, on this computer only, that hands an exported IFC to
the BIM Viewer in the browser.

Browsers can't open files from disk by path, so the Revit button serves the
export at http://127.0.0.1:<port>/models/<name>.ifc and opens the viewer with
?model=<that link>. When a built copy of the viewer sits in the extension's
`viewer` folder, it is served from the same address, so no separate viewer
server (npm run dev) is needed and everything works offline.

Standard library only, and valid in both IronPython 2.7 (pyRevit's default
engine) and CPython 3 (pyRevit's CPython engine, and the tests). Listens on
127.0.0.1 only, so nothing is reachable from other computers. Stops by
itself after a period with no requests.
"""
import os
import socket
import uuid
import threading
import time
from email.utils import formatdate

try:  # CPython 3
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from socketserver import ThreadingMixIn
    from urllib.parse import quote, unquote, urlparse
except ImportError:  # IronPython 2.7
    from BaseHTTPServer import BaseHTTPRequestHandler, HTTPServer
    from SocketServer import ThreadingMixIn
    from urllib import quote, unquote
    from urlparse import urlparse

MODEL_ROUTE = "/models/"
CHUNK = 256 * 1024

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".frag": "application/octet-stream",
}


class _Server(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # keep Revit's output quiet
            pass

        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "*")
            # Chrome asks before a website reads from this computer's network.
            self.send_header("Access-Control-Allow-Private-Network", "true")

        def _resolve(self):
            path = unquote(urlparse(self.path).path)
            if path.startswith(MODEL_ROUTE):
                if path == state["model_route"]:
                    return state["model_path"], ".ifc", True
                return None, None, False
            if not state["viewer_dir"]:
                return None, None, False
            if path in ("", "/"):
                path = "/index.html"
            root = os.path.realpath(state["viewer_dir"])
            full = os.path.realpath(os.path.join(root, path.lstrip("/")))
            if not full.startswith(root + os.sep) or not os.path.isfile(full):
                return None, None, False
            ext = os.path.splitext(full)[1].lower()
            if ext not in MIME_TYPES:
                return None, None, False
            return full, ext, False

        def _send(self, with_body):
            state["last_request"] = time.time()
            path, ext, is_model = self._resolve()
            if not path:
                self.send_response(404)
                self._cors()
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", "9")
                self.end_headers()
                if with_body:
                    self.wfile.write(b"Not found")
                return
            size = os.path.getsize(path)
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", MIME_TYPES.get(ext, "application/octet-stream"))
            self.send_header("Content-Length", str(size))
            self.send_header(
                "Last-Modified", formatdate(os.path.getmtime(path), usegmt=True)
            )
            self.send_header("Cache-Control", "no-store" if is_model else "no-cache")
            self.end_headers()
            if not with_body:
                return
            stream = open(path, "rb")
            try:
                while True:
                    data = stream.read(CHUNK)
                    if not data:
                        break
                    self.wfile.write(data)
            except socket.error:
                pass  # the browser went away mid-download
            finally:
                stream.close()

        def do_OPTIONS(self):
            state["last_request"] = time.time()
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_HEAD(self):
            self._send(False)

        def do_GET(self):
            self._send(True)

    return Handler


class ModelServer(object):
    """Serves one IFC (and optionally the viewer) until idle for too long."""

    def __init__(self, model_path, viewer_dir=None, idle_seconds=1800, port=0):
        self.model_path = os.path.abspath(model_path)
        self.model_name = os.path.basename(self.model_path)
        self.model_route = MODEL_ROUTE + uuid.uuid4().hex + "/" + self.model_name
        self.viewer_dir = viewer_dir if viewer_dir and os.path.isfile(
            os.path.join(viewer_dir, "index.html")) else None
        self.idle_seconds = idle_seconds
        self._state = {
            "model_path": self.model_path,
            "model_route": self.model_route,
            "viewer_dir": self.viewer_dir,
            "last_request": time.time(),
        }
        self._httpd = _Server(("127.0.0.1", port), _make_handler(self._state))
        self.port = self._httpd.server_address[1]
        self._stopped = threading.Event()

    @property
    def base_url(self):
        return "http://127.0.0.1:{0}/".format(self.port)

    @property
    def model_url(self):
        return self.base_url + quote(self.model_route.lstrip("/"))

    @property
    def serves_viewer(self):
        return self.viewer_dir is not None

    def viewer_link(self, external_viewer_url=None):
        """The address to open in the browser."""
        if self.serves_viewer and not external_viewer_url:
            return self.base_url + "?model=" + quote(
                quote(self.model_route.lstrip("/")), safe="")
        viewer = external_viewer_url or "http://localhost:5173/"
        separator = "&" if "?" in viewer else "?"
        return viewer + separator + "model=" + quote(self.model_url, safe="")

    def start(self):
        serve = threading.Thread(target=self._httpd.serve_forever)
        serve.daemon = True
        serve.start()
        watch = threading.Thread(target=self._watch_idle)
        watch.daemon = True
        watch.start()
        return self

    def _watch_idle(self):
        while not self._stopped.is_set():
            self._stopped.wait(5)
            if time.time() - self._state["last_request"] > self.idle_seconds:
                self.stop()

    def stop(self):
        if self._stopped.is_set():
            return
        self._stopped.set()
        try:
            self._httpd.shutdown()
        finally:
            self._httpd.server_close()


def is_reachable(url, timeout=1.5):
    """True if something is listening at the URL's host and port."""
    parts = urlparse(url)
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        conn = socket.create_connection((parts.hostname, port), timeout)
        conn.close()
        return True
    except (socket.error, socket.timeout, ValueError, TypeError):
        return False
