from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from typing import Callable, Optional
from verify import validate_content_payload, verify_content_signature

MAX_BODY_BYTES = 1024 * 1024


def make_handler(
    secret: str = "",
    tolerance_seconds: int = 300,
    on_event: Optional[Callable[[dict], None]] = None,
):
    class ReceiverHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args) -> None:  # noqa: A002
            return

        def _send_json(self, status: int, body: dict) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self) -> None:  # noqa: N802
            length = int(self.headers.get("Content-Length") or "0")
            if length > MAX_BODY_BYTES:
                self._send_json(413, {"error": "Payload too large"})
                return
            raw_body = self.rfile.read(length)

            if secret:
                sig_header = self.headers.get("X-Perqz-Signature")
                check = verify_content_signature(
                    secret=secret,
                    header=sig_header,
                    raw_body=raw_body,
                    tolerance_seconds=tolerance_seconds,
                )
                if not check["ok"]:
                    self._send_json(401, {"error": "Invalid signature", "reason": check["reason"]})
                    return

            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except Exception:
                self._send_json(400, {"error": "Invalid JSON body"})
                return

            if not validate_content_payload(payload):
                self._send_json(400, {"error": "Invalid content-function payload shape"})
                return

            record = {
                "deliveryId": self.headers.get("X-Perqz-Delivery") or payload["id"],
                "event": self.headers.get("X-Perqz-Event") or payload["event"],
                "payload": payload,
            }
            if on_event:
                on_event(record)
            self._send_json(
                200,
                {"ok": True, "deliveryId": record["deliveryId"], "event": record["event"]},
            )

        def do_GET(self) -> None:  # noqa: N802
            self._send_json(405, {"error": "Method not allowed"})

    return ReceiverHandler


def create_server(host: str = "127.0.0.1", port: int = 4006, secret: str = "", on_event=None):
    return HTTPServer((host, port), make_handler(secret=secret, on_event=on_event))


if __name__ == "__main__":
    # standards-ok: env-documented standalone example configuration documented in README.md
    port = int(os.environ.get("PORT", "4006"))
    # standards-ok: env-documented standalone example configuration documented in README.md
    secret = os.environ.get("PERQZ_WEBHOOK_SECRET", "")
    srv = create_server(port=port, secret=secret)
    print(f"[content-webhook-py] listening on http://127.0.0.1:{port}")
    srv.serve_forever()
