const http = require("node:http");
const { verifyContentSignature } = require("../content-webhook-receiver/verify");

const MAX_BODY_BYTES = 1024 * 1024;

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

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * Creates a zero-dep HTTP server that caches read-only `/api/content/v1/collections/<slug>`
 * responses in memory and invalidates them on signed `POST /webhook/revalidate` events.
 */
function createRevalidateServer({
  baseUrl,
  contentKey,
  webhookSecret,
  fetchImpl = fetch,
  nowSeconds = () => Math.floor(Date.now() / 1000),
} = {}) {
  const normalizedBase = (baseUrl || "https://perqz.in").replace(/\/+$/, "");
  const cache = new Map();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, cachedCollections: Array.from(cache.keys()) });
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/collections/")) {
      const slug = decodeURIComponent(url.pathname.slice("/collections/".length));
      if (!slug || slug.includes("/")) {
        sendJson(res, 400, { error: "invalid_collection_slug" });
        return;
      }
      const cacheKey = `${slug}${url.search}`;
      const cached = cache.get(cacheKey);
      if (cached) {
        sendJson(res, 200, cached.data, { "X-Cache": "HIT" });
        return;
      }

      try {
        const upstreamUrl = `${normalizedBase}/api/content/v1/collections/${encodeURIComponent(slug)}${url.search}`;
        const upstreamRes = await fetchImpl(upstreamUrl, {
          headers: {
            "X-Perqz-Key": contentKey || "",
            Accept: "application/json",
          },
        });
        const data = await upstreamRes.json();
        if (!upstreamRes.ok) {
          sendJson(res, upstreamRes.status, data, { "X-Cache": "BYPASS" });
          return;
        }
        cache.set(cacheKey, { slug, data, fetchedAt: new Date().toISOString() });
        sendJson(res, 200, data, { "X-Cache": "MISS" });
      } catch (err) {
        sendJson(res, 502, {
          error: "upstream_fetch_failed",
          message: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/webhook/revalidate") {
      let rawBody;
      try {
        rawBody = await readRawBody(req);
      } catch (err) {
        sendJson(res, 413, { error: err instanceof Error ? err.message : "payload_too_large" });
        return;
      }

      const sigHeader = req.headers["x-perqz-signature"];
      const check = verifyContentSignature({
        secret: webhookSecret,
        header: typeof sigHeader === "string" ? sigHeader : "",
        rawBody,
        nowSeconds: nowSeconds(),
      });
      if (!check.ok) {
        sendJson(res, 401, { error: "invalid_signature", reason: check.reason });
        return;
      }

      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { error: "invalid_json" });
        return;
      }

      const collection = payload?.data?.collection;
      let removed = 0;
      if (typeof collection === "string" && collection.length > 0) {
        for (const [k, v] of cache.entries()) {
          if (v.slug === collection) {
            cache.delete(k);
            removed += 1;
          }
        }
      }

      sendJson(res, 200, {
        ok: true,
        event: payload?.event ?? null,
        invalidated: collection ?? null,
        removedEntries: removed,
      });
      return;
    }

    sendJson(res, 404, { error: "not_found" });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4010);
  const server = createRevalidateServer({
    // standards-ok: env-documented standalone example env var documented in README.md
    baseUrl: process.env.PERQZ_BASE_URL || "https://perqz.in",
    // standards-ok: env-documented standalone example env var documented in README.md
    contentKey: process.env.PERQZ_CONTENT_KEY || "",
    // standards-ok: env-documented standalone example env var documented in README.md
    webhookSecret: process.env.PERQZ_WEBHOOK_SECRET || "",
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Perqz content revalidate server listening on http://127.0.0.1:${port}`);
  });
}

module.exports = { createRevalidateServer };
