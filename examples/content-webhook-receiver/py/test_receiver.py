import hashlib
import hmac
import json
import os
import threading
import time
import unittest
import urllib.error
import urllib.request

from server import create_server
from verify import verify_content_signature


def sign(secret: str, t: int, raw_body: bytes) -> str:
    sig = hmac.new(secret.encode("utf-8"), f"{t}.".encode("utf-8") + raw_body, hashlib.sha256).hexdigest()
    return f"t={t},v1={sig}"


class ReceiverTest(unittest.TestCase):
    def test_hmac_verification_and_rejections(self) -> None:
        # standards-ok: secret-pattern synthetic test-only HMAC fixture
        secret = "whsec_test_content_fn_py_123"
        events = []
        srv = create_server(port=0, secret=secret, on_event=events.append)
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        port = srv.server_address[1]
        url = f"http://127.0.0.1:{port}/"

        try:
            now = int(time.time())
            payload = {
                "id": "11111111-1111-4111-8111-111111111111",
                "event": "entry.published",
                "created": "2026-12-16T00:00:00.000Z",
                "data": {
                    "businessCode": "acme",
                    "collection": "blog-posts",
                    "entrySlug": "hello-world",
                    "entryId": "ent_123",
                    "status": "published",
                    "at": "2026-12-16T00:00:00.000Z",
                },
            }
            raw_body = json.dumps(payload, indent=2).encode("utf-8")

            req = urllib.request.Request(
                url,
                data=raw_body,
                method="POST",
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "Perqz-Content-Functions/1.0",
                    "X-Perqz-Event": "entry.published",
                    "X-Perqz-Delivery": payload["id"],
                    "X-Perqz-Signature": sign(secret, now, raw_body),
                },
            )
            with urllib.request.urlopen(req) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(json.loads(resp.read().decode("utf-8"))["ok"], True)
            self.assertEqual(len(events), 1)

            # Re-stringified body fails signature_mismatch
            compact = json.dumps(payload).encode("utf-8")
            bad_req = urllib.request.Request(
                url,
                data=compact,
                method="POST",
                headers={"Content-Type": "application/json", "X-Perqz-Signature": sign(secret, now, raw_body)},
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(bad_req)
            self.assertEqual(ctx.exception.code, 401)
            self.assertEqual(json.loads(ctx.exception.read().decode("utf-8"))["reason"], "signature_mismatch")

            # Expired timestamp (> 300s) fails
            stale_req = urllib.request.Request(
                url,
                data=raw_body,
                method="POST",
                headers={"Content-Type": "application/json", "X-Perqz-Signature": sign(secret, now - 301, raw_body)},
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx2:
                urllib.request.urlopen(stale_req)
            self.assertEqual(ctx2.exception.code, 401)
            self.assertEqual(json.loads(ctx2.exception.read().decode("utf-8"))["reason"], "timestamp_out_of_tolerance")
        finally:
            srv.shutdown()
            srv.server_close()

    def test_golden_vectors_fixture(self) -> None:
        fixture_path = os.path.join(os.path.dirname(__file__), "..", "fixtures", "vectors.json")
        with open(fixture_path, "r", encoding="utf-8") as f:
            fixture = json.load(f)
        for v in fixture["vectors"]:
            res = verify_content_signature(
                secret=fixture["hmacKey"],
                header=v["headers"].get("X-Perqz-Signature"),
                raw_body=v["rawBody"].encode("utf-8"),
                now_seconds=v["nowSeconds"],
                tolerance_seconds=fixture["toleranceSeconds"],
            )
            self.assertEqual(res["ok"], v["expectedOk"], v["name"])
            self.assertEqual(res.get("reason"), v["expectedReason"], v["name"])


if __name__ == "__main__":
    unittest.main()
