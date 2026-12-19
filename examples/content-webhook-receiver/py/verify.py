import hashlib
import hmac
import json
import re
import sys
import time
from typing import Any, Dict, Optional

SIGNATURE_RE = re.compile(r"^t=(\d+),v1=([0-9a-f]{64})$")
DEFAULT_TOLERANCE_SECONDS = 300


def verify_content_signature(
    secret: str,
    header: Optional[str],
    raw_body: bytes,
    now_seconds: Optional[int] = None,
    tolerance_seconds: int = DEFAULT_TOLERANCE_SECONDS,
) -> Dict[str, Any]:
    if not secret:
        return {"ok": False, "reason": "missing_secret"}
    if not isinstance(header, str) or not header.strip():
        return {"ok": False, "reason": "missing_signature"}
    m = SIGNATURE_RE.match(header.strip())
    if not m:
        return {"ok": False, "reason": "invalid_signature_header"}

    ts = int(m.group(1))
    v1_hex = m.group(2)
    now = int(time.time()) if now_seconds is None else int(now_seconds)
    if abs(now - ts) > tolerance_seconds:
        return {"ok": False, "reason": "timestamp_out_of_tolerance"}

    signed_payload = f"{ts}.".encode("utf-8") + raw_body
    expected_hex = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hex, v1_hex):
        return {"ok": False, "reason": "signature_mismatch"}

    return {"ok": True, "timestamp": ts}


def validate_content_payload(payload: Any) -> bool:
    if not isinstance(payload, dict):
        return False
    for key in ("id", "event", "created"):
        if not isinstance(payload.get(key), str) or not payload.get(key):
            return False
    data = payload.get("data")
    if not isinstance(data, dict):
        return False
    for key in ("businessCode", "collection", "entrySlug", "entryId", "at"):
        if not isinstance(data.get(key), str):
            return False
    return True


if __name__ == "__main__":
    if "--check" in sys.argv:
        req = json.loads(sys.stdin.read())
        res = verify_content_signature(
            secret=req.get("secret", ""),
            header=req.get("header"),
            raw_body=req.get("rawBody", "").encode("utf-8"),
            now_seconds=req.get("nowSeconds"),
        )
        print(json.dumps(res))
