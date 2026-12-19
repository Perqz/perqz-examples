const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const test = require("node:test");
const { createRevalidateServer } = require("./server");

// standards-ok: secret-pattern (test-only HMAC key for local smoke test)
const TEST_WEBHOOK_KEY = "whsec_test_revalidate_key";

function signBody(rawBody, key, timestamp) {
  const mac = crypto.createHmac("sha256", key).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

test("cached delivery content is served as HIT and invalidated by signed X-Perqz-Signature webhook", async () => {
  let upstreamFetches = 0;
  let currentTitle = "Initial Title";

  const upstream = http.createServer((req, res) => {
    if (req.url === "/api/content/v1/collections/articles") {
      upstreamFetches += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          version: "v1",
          entries: [{ id: "ent_01", slug: "launch-notes", values: { title: currentTitle } }],
        }),
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { code: "not_found", message: "Not found" } }));
  });

  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const upstreamPort = upstream.address().port;

  const fixedNow = 1700000000;
  const app = createRevalidateServer({
    baseUrl: `http://127.0.0.1:${upstreamPort}`,
    contentKey: "pzc_test_key",
    webhookSecret: TEST_WEBHOOK_KEY,
    nowSeconds: () => fixedNow,
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const appPort = app.address().port;
  const base = `http://127.0.0.1:${appPort}`;

  try {
    // 1. First read: cache MISS, fetches v1
    const r1 = await fetch(`${base}/collections/articles`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-cache"), "MISS");
    const j1 = await r1.json();
    assert.equal(j1.entries[0].values.title, "Initial Title");
    assert.equal(upstreamFetches, 1);

    // 2. Second read: cache HIT, upstream still 1
    currentTitle = "Updated Title";
    const r2 = await fetch(`${base}/collections/articles`);
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get("x-cache"), "HIT");
    const j2 = await r2.json();
    assert.equal(j2.entries[0].values.title, "Initial Title");
    assert.equal(upstreamFetches, 1);

    // 3. Unsigned / tampered webhook is rejected with 401 and leaves cache intact
    const eventBody = JSON.stringify({
      id: "evt_01",
      event: "entry.published",
      created: "2026-12-16T00:00:00.000Z",
      data: {
        businessCode: "demo",
        collection: "articles",
        entrySlug: "launch-notes",
        entryId: "ent_01",
        status: "published",
        at: "2026-12-16T00:00:00.000Z",
      },
    });
    const badHook = await fetch(`${base}/webhook/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Perqz-Signature": `t=${fixedNow},v1=${"0".repeat(64)}`,
      },
      body: eventBody,
    });
    assert.equal(badHook.status, 401);

    // 4. Valid HMAC-signed webhook invalidates the cached collection
    const goodHook = await fetch(`${base}/webhook/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Perqz-Signature": signBody(eventBody, TEST_WEBHOOK_KEY, fixedNow),
      },
      body: eventBody,
    });
    assert.equal(goodHook.status, 200);
    const hookJson = await goodHook.json();
    assert.equal(hookJson.ok, true);
    assert.equal(hookJson.invalidated, "articles");
    assert.equal(hookJson.removedEntries, 1);

    // 5. Next read is cache MISS and returns updated v2 from upstream
    const r3 = await fetch(`${base}/collections/articles`);
    assert.equal(r3.status, 200);
    assert.equal(r3.headers.get("x-cache"), "MISS");
    const j3 = await r3.json();
    assert.equal(j3.entries[0].values.title, "Updated Title");
    assert.equal(upstreamFetches, 2);
  } finally {
    await new Promise((resolve) => app.close(resolve));
    await new Promise((resolve) => upstream.close(resolve));
  }
});
