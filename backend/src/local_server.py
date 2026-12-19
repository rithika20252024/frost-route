import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault("LOCAL_MODE", "1")
from app import lambda_handler  # noqa: E402


class LocalHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Keep local dev output concise
        print(f"[FrostRoute API] {self.address_string()} - {format % args}")

    def _handle(self, method: str):
        try:
            length = int(self.headers.get("Content-Length", 0) or 0)
        except ValueError:
            length = 0
        if length > 65536:
            self.send_response(413)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"error": "Payload too large"}')
            return

        body = self.rfile.read(length).decode("utf-8", errors="replace") if length > 0 else None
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
    server = ThreadingHTTPServer(("0.0.0.0", port), LocalHandler)
    print(f"FrostRoute local API running on http://localhost:{port} (threaded, LOCAL_MODE=1)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down local API...")
        server.server_close()
