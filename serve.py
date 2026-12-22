import argparse
import functools
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import webbrowser

PUBLIC = {
    "/", "/index.html", "/agent-guide.html",
    "/web/styles/workbench.css", "/web/assets/product-icon.svg",
    "/web/js/app.js", "/web/js/geometry.js", "/web/js/ink.js",
    "/web/js/storage.js", "/web/js/i18n-static.js", "/web/js/i18n.js",
}
class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(HTTPStatus.FORBIDDEN)
            return None
        if urlsplit(self.path).path not in PUBLIC:
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        super().end_headers()

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8770)
    p.add_argument("--no-browser", action="store_true")
    args = p.parse_args()
    handler = functools.partial(Handler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"ReverseTrace Next: {url}", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
