const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { buildDeliveryUrl, buildSite, escapeHtml } = require("./build");

test("content-static-site builds index and entry HTML pages in fixture mode", async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "perqz-ssg-"));
  try {
    const res = await buildSite({ mode: "fixture", outDir });
    assert.equal(res.entryCount, 1);
    assert.deepEqual(res.files, ["index.html", "launch-notes.html"]);

    const indexHtml = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
    assert.match(indexHtml, /<h1>Articles<\/h1>/);
    assert.match(indexHtml, /Locale: <strong>ta<\/strong>/);
    assert.match(indexHtml, /Page 1 \/ 1 \(1 total\)/);
    assert.match(indexHtml, /href="\.\/launch-notes\.html"/);
    assert.match(indexHtml, /வெளியீட்டு குறிப்புகள்/);
    assert.match(indexHtml, /Ananya/);
    assert.match(indexHtml, /199/);

    const entryHtml = fs.readFileSync(path.join(outDir, "launch-notes.html"), "utf8");
    assert.match(entryHtml, /<h1>வெளியீட்டு குறிப்புகள்<\/h1>/);
    assert.match(entryHtml, /Author: Ananya/);
    assert.match(entryHtml, /Price: 199/);

    const url = buildDeliveryUrl({
      baseUrl: "https://perqz.in",
      slug: "articles",
      fields: ["title", "price"],
      populate: "author",
      sort: "price:desc",
      page: 1,
      pageSize: 25,
      locale: "ta",
    });
    assert.match(url, /fields=title%2Cprice/);
    assert.match(url, /populate=author/);
    assert.match(url, /sort=price%3Adesc/);
    assert.equal(escapeHtml("<script>"), "&lt;script&gt;");
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
