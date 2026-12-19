const crypto = require("node:crypto");

const SIGNATURE_RE = /^t=(\d+),v1=([0-9a-f]{64})$/;
const DEFAULT_TOLERANCE_SECONDS = 300;

/**
 * Verify a Stripe-style `X-Perqz-Signature` header (`t=<unixSeconds>,v1=<hex>`)
 * against the exact raw request body bytes.
 */
function verifyContentSignature({
  secret,
  header,
  rawBody,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
}) {
  if (typeof secret !== "string" || secret.length === 0) {
    return { ok: false, reason: "missing_secret" };
  }
  if (typeof header !== "string" || header.trim().length === 0) {
    return { ok: false, reason: "missing_signature" };
  }
  const match = SIGNATURE_RE.exec(header.trim());
  if (!match) {
    return { ok: false, reason: "invalid_signature_header" };
  }

  const timestamp = Number.parseInt(match[1], 10);
  const v1Hex = match[2];
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { ok: false, reason: "timestamp_out_of_tolerance" };
  }

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody ?? "");
  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${bodyStr}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const receivedBuf = Buffer.from(v1Hex, "hex");
  if (
    expectedBuf.length !== receivedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    return { ok: false, reason: "signature_mismatch" };
  }

  return { ok: true, timestamp };
}

function validateContentPayload(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (typeof payload.id !== "string" || !payload.id) return false;
  if (typeof payload.event !== "string" || !payload.event) return false;
  if (typeof payload.created !== "string" || !payload.created) return false;
  const d = payload.data;
  if (!d || typeof d !== "object") return false;
  return (
    typeof d.businessCode === "string" &&
    typeof d.collection === "string" &&
    typeof d.entrySlug === "string" &&
    typeof d.entryId === "string" &&
    typeof d.at === "string"
  );
}

module.exports = {
  DEFAULT_TOLERANCE_SECONDS,
  SIGNATURE_RE,
  validateContentPayload,
  verifyContentSignature,
};
