"""Serve the static explorer and its explicit browser routes on loopback."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import urlsplit

PAGES = {
    "/", "/overview", "/workbench", "/browse", "/explore", "/export", "/reports",
    "/manifest", "/taxonomy", "/sql", "/help", "/methods", "/settings", "/login",
    "/signup", "/saved", "/profile", "/not-found", "/index.html",
}
ISSUE_PATH = re.compile(r"/issue/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+/[1-9][0-9]*")


class ExplorerHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".mjs": "text/javascript",
    }

    def send_head(self):
        original = self.path
        try:
            pathname = urlsplit(original).path.rstrip("/") or "/"
        except ValueError:
            self.send_error(400)
            return None
        alias = pathname.removeprefix("/app") if pathname.startswith("/app/") else pathname
        if pathname == "/app" or alias in PAGES or ISSUE_PATH.fullmatch(pathname):
            self.path = "/index.html"
        try:
            return super().send_head()
        finally:
            self.path = original

    def send_error(self, code, message=None, explain=None):
        page = Path(self.directory) / "404.html"
        if code != 404 or self.command != "GET" or not page.is_file():
            return super().send_error(code, message, explain)
        body = page.read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_request(self, code="-", size="-"):
        self.log_message("%s %s", self.command or "-", code)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    docs = Path(__file__).resolve().parents[1] / "docs"
    handler = partial(ExplorerHandler, directory=docs)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Explorer listening at http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
