const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { createReceiverServer } = require("./server");
const { verifyContentSignature } = require("./verify");

function sign(secret, t, rawBody) {
  const hex = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return `t=${t},v1=${hex}`;
}

function post(url, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: "POST", headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
        });
      });
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

test("content-webhook-receiver verifies valid HMAC signatures and rejects bad ones", async () => {
  // standards-ok: secret-pattern synthetic test-only HMAC fixture
  const secret = "whsec_test_content_fn_123";
  const events = [];
  const server = createReceiverServer({
    secret,
    onEvent: (ev) => events.push(ev),
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}/`;

  try {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      id: "11111111-1111-4111-8111-111111111111",
      event: "entry.published",
      created: "2026-12-16T00:00:00.000Z",
      data: {
        businessCode: "acme",
        collection: "blog-posts",
        entrySlug: "hello-world",
        entryId: "ent_123",
        status: "published",
        at: "2026-12-16T00:00:00.000Z",
      },
    };
    const rawBody = JSON.stringify(payload, null, 2);

    // 1. Valid signature over exact rawBody
    const okRes = await post(
      url,
      {
        "Content-Type": "application/json",
        "User-Agent": "Perqz-Content-Functions/1.0",
        "X-Perqz-Event": "entry.published",
        "X-Perqz-Delivery": payload.id,
        "X-Perqz-Signature": sign(secret, now, rawBody),
      },
      rawBody,
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.ok, true);
    assert.equal(events.length, 1);

    // 2. Re-stringified body (same JSON, different bytes) fails verification
    const compactBody = JSON.stringify(payload);
    const tamperedRes = await post(
      url,
      {
        "Content-Type": "application/json",
        "X-Perqz-Signature": sign(secret, now, rawBody),
      },
      compactBody,
    );
    assert.equal(tamperedRes.status, 401);
    assert.equal(tamperedRes.body.reason, "signature_mismatch");

    // 3. Expired timestamp (> 300s) fails
    const stale = now - 301;
    const staleRes = await post(
      url,
      {
        "Content-Type": "application/json",
        "X-Perqz-Signature": sign(secret, stale, rawBody),
      },
      rawBody,
    );
    assert.equal(staleRes.status, 401);
    assert.equal(staleRes.body.reason, "timestamp_out_of_tolerance");

    // 4. Malformed header & missing signature fail
    const malformedRes = await post(
      url,
      { "Content-Type": "application/json", "X-Perqz-Signature": "v1=deadbeef" },
      rawBody,
    );
    assert.equal(malformedRes.status, 401);
    assert.equal(malformedRes.body.reason, "invalid_signature_header");

    const missingRes = await post(url, { "Content-Type": "application/json" }, rawBody);
    assert.equal(missingRes.status, 401);
    assert.equal(missingRes.body.reason, "missing_signature");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("golden vectors fixture matches verifyContentSignature verdicts", () => {
  const fixturePath = path.join(__dirname, "fixtures", "vectors.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  for (const v of fixture.vectors) {
    const res = verifyContentSignature({
      secret: fixture.hmacKey,
      header: v.headers["X-Perqz-Signature"],
      rawBody: v.rawBody,
      nowSeconds: v.nowSeconds,
      toleranceSeconds: fixture.toleranceSeconds,
    });
    assert.equal(res.ok, v.expectedOk, `${v.name} ok`);
    assert.equal(res.reason ?? null, v.expectedReason, `${v.name} reason`);
  }
});
