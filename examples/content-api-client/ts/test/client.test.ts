import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import test from "node:test";
import { buildCollectionQuery, ContentApiError, PerqzContentClient } from "../src/client";

const FIXTURE = JSON.parse(
  readFileSync(resolve(__dirname, "../../../fixtures/delivery-responses.json"), "utf8"),
);
const MULTI_PAGE = JSON.parse(
  readFileSync(resolve(__dirname, "../../../fixtures/multi-page.json"), "utf8"),
);

test("PerqzContentClient builds query strings and parses collection, media, and error fixtures", async () => {
  const urls: string[] = [];
  const client = new PerqzContentClient("pzc_test_key", {
    baseUrl: "https://perqz.in",
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.includes("/collections/missing")) {
        return {
          ok: false,
          status: 404,
          json: async () => FIXTURE.errorResponse,
          text: async () => "",
        };
      }
      if (url.includes("/collections/articles")) {
        return {
          ok: true,
          status: 200,
          json: async () => FIXTURE.collectionResponse,
          text: async () => "",
        };
      }
      if (url.includes("/collections")) {
        return {
          ok: true,
          status: 200,
          json: async () => FIXTURE.collectionsListResponse,
          text: async () => "",
        };
      }
      if (url.includes("/media/")) {
        return {
          ok: true,
          status: 200,
          json: async () => FIXTURE.mediaResponse,
          text: async () => "",
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
    },
  });

  const qs = buildCollectionQuery({
    locale: "ta",
    populate: "*",
    fields: ["title", "price"],
    sort: "price:desc",
    page: 1,
    pageSize: 25,
    filters: { price: { $gte: 100 } },
  });
  assert.ok(qs.includes("locale=ta"));
  assert.ok(qs.includes("populate=*") || qs.includes("populate=%2A"));
  assert.ok(qs.includes("sort=price%3Adesc"));

  const list = await client.listCollections();
  assert.equal(list.collections[0].slug, "articles");

  const col = await client.getCollection<{ title: string; price: number }>("articles", {
    locale: "ta",
    populate: "*",
    page: 1,
    pageSize: 25,
  });
  assert.equal(col.locale, "ta");
  assert.equal(col.entries[0].slug, "launch-notes");
  assert.equal(col.entries[0].values.price, 199);
  assert.equal(col.pagination?.total, 1);

  const media = await client.getMedia<{ asset: { id: string } }>(
    "11111111-1111-4111-8111-111111111111",
    { w: 800, format: "webp" },
  );
  assert.equal(media.asset.id, "11111111-1111-4111-8111-111111111111");

  await assert.rejects(
    () => client.getCollection("missing"),
    (err: unknown) =>
      err instanceof ContentApiError && err.status === 404 && err.code === "unknown_collection",
  );
});

test("PerqzContentClient iterCollection auto-paginates and retries 429/5xx but never 4xx over HTTP", async () => {
  let retryCalls = 0;
  let badReqCalls = 0;
  const pagesSeen: string[] = [];

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/api/content/v1/collections/articles") {
      const page = url.searchParams.get("page") ?? "1";
      pagesSeen.push(page);
      res.statusCode = 200;
      res.end(JSON.stringify(page === "2" ? MULTI_PAGE.page2 : MULTI_PAGE.page1));
      return;
    }
    if (url.pathname === "/api/content/v1/collections/rate-limited") {
      retryCalls += 1;
      if (retryCalls === 1) {
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { code: "rate_limited", message: "Slow down" } }));
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify(MULTI_PAGE.page2));
      return;
    }
    if (url.pathname === "/api/content/v1/collections/bad-request") {
      badReqCalls += 1;
      res.statusCode = 400;
      res.end(JSON.stringify({ error: { code: "bad_query", message: "Invalid filter" } }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify(FIXTURE.errorResponse));
  });

  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", () => resolveListen()));
  try {
    const addr = server.address() as AddressInfo;
    const sleepDelays: number[] = [];
    const client = new PerqzContentClient("pzc_test_key", {
      baseUrl: `http://127.0.0.1:${addr.port}`,
      maxRetries: 2,
      baseDelayMs: 1,
      maxDelayMs: 5,
      sleep: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    const slugs: string[] = [];
    for await (const entry of client.iterCollection("articles", { pageSize: 2 })) {
      slugs.push(entry.slug);
    }
    assert.deepEqual(slugs, ["first-post", "second-post", "third-post"]);
    assert.deepEqual(pagesSeen, ["1", "2"]);

    const recovered = await client.getCollection("rate-limited");
    assert.equal(recovered.entries[0].slug, "third-post");
    assert.equal(retryCalls, 2);
    assert.equal(sleepDelays.length, 1);

    await assert.rejects(
      () => client.getCollection("bad-request"),
      (err: unknown) =>
        err instanceof ContentApiError && err.status === 400 && err.code === "bad_query",
    );
    assert.equal(badReqCalls, 1);
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
});
