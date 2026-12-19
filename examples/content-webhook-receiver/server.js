const http = require("node:http");
const { validateContentPayload, verifyContentSignature } = require("./verify");

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(raw),
  });
  res.end(raw);
}

function createReceiverServer({ secret = "", toleranceSeconds = 300, onEvent } = {}) {
  return http.createServer(async (req, res) => {
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "Method not allowed" });
      return;
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req);
    } catch {
      sendJson(res, 413, { error: "Payload too large" });
      return;
    }

    if (secret) {
      const sigHeader = req.headers["x-perqz-signature"];
      const check = verifyContentSignature({
        secret,
        header: Array.isArray(sigHeader) ? sigHeader[0] : sigHeader,
        rawBody,
        toleranceSeconds,
      });
      if (!check.ok) {
        sendJson(res, 401, { error: "Invalid signature", reason: check.reason });
        return;
      }
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      sendJson(res, 400, { error: "Invalid JSON body" });
      return;
    }

    if (!validateContentPayload(payload)) {
      sendJson(res, 400, { error: "Invalid content-function payload shape" });
      return;
    }

    const eventHeader = req.headers["x-perqz-event"];
    const deliveryHeader = req.headers["x-perqz-delivery"];
    const record = {
      deliveryId: deliveryHeader || payload.id,
      event: eventHeader || payload.event,
      payload,
    };

    if (onEvent) {
      onEvent(record);
    } else {
      console.log(
        `[content-webhook] ${record.event} delivery=${record.deliveryId} collection=${payload.data.collection} slug=${payload.data.entrySlug}`,
      );
    }

    sendJson(res, 200, { ok: true, deliveryId: record.deliveryId, event: record.event });
  });
}

if (require.main === module) {
  // standards-ok: env-documented standalone example configuration documented in examples/content-webhook-receiver/README.md
  const port = Number(process.env.PORT || 4005);
  // standards-ok: env-documented standalone example configuration documented in examples/content-webhook-receiver/README.md
  const secret = process.env.PERQZ_WEBHOOK_SECRET || "";
  const server = createReceiverServer({ secret });
  server.listen(port, "127.0.0.1", () => {
    console.log(
      `[content-webhook] listening on http://127.0.0.1:${port} (signature verification: ${secret ? "enabled" : "disabled"})`,
    );
  });
}

module.exports = { createReceiverServer };
