import os
from http.server import BaseHTTPRequestHandler, HTTPServer

os.environ.setdefault("LOCAL_MODE", "1")
from app import lambda_handler  # noqa: E402


class LocalHandler(BaseHTTPRequestHandler):
    def _handle(self, method: str):
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode("utf-8") if length > 0 else None
        res = lambda_handler({"httpMethod": method, "path": self.path, "body": body})
        self.send_response(res["statusCode"])
        for k, v in res["headers"].items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(res["body"].encode("utf-8"))

    def do_OPTIONS(self):
        self._handle("OPTIONS")

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "3001"))
    print(f"FrostRoute local API running on http://localhost:{port}")
    HTTPServer(("0.0.0.0", port), LocalHandler).serve_forever()
