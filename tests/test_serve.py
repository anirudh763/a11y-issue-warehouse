"""The local explorer server answers unknown paths with the not-found page and a 404."""
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import threading

from warehouse.serve import ExplorerHandler

DOCS = Path(__file__).resolve().parents[1] / "docs"


def test_unknown_path_gets_not_found_page_with_404():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(ExplorerHandler, directory=DOCS))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        for path, status in [("/no-such-page", 404), ("/workbench", 200), ("/data/missing.json", 404)]:
            conn = HTTPConnection(*server.server_address)
            conn.request("GET", path)
            response = conn.getresponse()
            body = response.read()
            conn.close()
            assert response.status == status, path
            if status == 404:
                assert b"<h1>Page not found</h1>" in body, path
                assert b'href="/workbench"' in body, path
    finally:
        server.shutdown()
        server.server_close()
