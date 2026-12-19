import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { ContentApiError, PerqzContentClient } from "../src/client";

const VECTORS = JSON.parse(
  readFileSync(resolve(__dirname, "../../../conformance/vectors.json"), "utf8"),
);

test("TS SDK conforms to shared query, collection, and error vectors", async () => {
  for (const qv of VECTORS.queryVectors) {
    let seenUrl = "";
    const client = new PerqzContentClient("pzc_conformance_key", {
      baseUrl: "https://perqz.in",
      fetchImpl: async (url) => {
        seenUrl = url;
        return {
          ok: true,
          status: 200,
          json: async () => VECTORS.collectionVector.body,
          text: async () => "",
        };
      },
    });
    await client.getCollection(qv.slug, qv.input);
    const parsed = new URL(seenUrl);
    assert.equal(parsed.pathname, qv.expectedPath);
    for (const [k, v] of Object.entries(qv.expectedQueryParams as Record<string, string>)) {
      assert.equal(parsed.searchParams.get(k), v, `query param ${k} mismatch`);
    }
  }

  const colClient = new PerqzContentClient("pzc_conformance_key", {
    baseUrl: "https://perqz.in",
    fetchImpl: async () => ({
      ok: true,
      status: VECTORS.collectionVector.status,
      json: async () => VECTORS.collectionVector.body,
      text: async () => "",
    }),
  });
  const col = await colClient.getCollection(VECTORS.collectionVector.slug);
  assert.equal(col.locale, VECTORS.collectionVector.expected.locale);
  assert.equal(col.entries.length, VECTORS.collectionVector.expected.entryCount);
  assert.equal(col.entries[0].slug, VECTORS.collectionVector.expected.firstSlug);
  assert.equal(col.pagination?.total, VECTORS.collectionVector.expected.total);

  for (const ev of VECTORS.errorVectors) {
    const errClient = new PerqzContentClient("pzc_conformance_key", {
      baseUrl: "https://perqz.in",
      fetchImpl: async () => ({
        ok: false,
        status: ev.status,
        json: async () => ev.body,
        text: async () => "",
      }),
    });
    await assert.rejects(
      () => errClient.getCollection(ev.slug),
      (err: unknown) =>
        err instanceof ContentApiError &&
        err.status === ev.expected.status &&
        err.code === ev.expected.code &&
        err.message === ev.expected.message,
    );
  }
});
