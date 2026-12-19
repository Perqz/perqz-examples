const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fetchJson(urlStr, contentKey) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const transport = url.protocol === "https:" ? https : http;
    const req = transport.request(
      url,
      {
        method: "GET",
        headers: {
          "X-Perqz-Key": contentKey,
          Accept: "application/json",
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function buildDeliveryUrl({ baseUrl, slug, fields, populate, sort, page, pageSize, locale }) {
  const params = new URLSearchParams();
  if (fields && fields.length) params.set("fields", fields.join(","));
  if (populate) params.set("populate", populate);
  if (sort) params.set("sort", sort);
  if (page) params.set("page", String(page));
  if (pageSize) params.set("pageSize", String(pageSize));
  if (locale) params.set("locale", locale);
  const qs = params.toString();
  return `${baseUrl.replace(/\/+$/, "")}/api/content/v1/collections/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`;
}

async function loadCollectionData(opts) {
  if (opts.mode === "fixture" || !opts.contentKey) {
    const fixturePath =
      opts.fixturePath ||
      path.resolve(__dirname, "..", "content-api-client", "fixtures", "delivery-responses.json");
    const parsed = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    return parsed.collectionResponse;
  }

  const queryOpts = {
    baseUrl: opts.baseUrl,
    slug: opts.slug,
    fields: opts.fields,
    populate: opts.populate,
    sort: opts.sort,
    page: opts.page,
    pageSize: opts.pageSize,
    locale: opts.locale,
  };
  let data = await fetchJson(buildDeliveryUrl(queryOpts), opts.contentKey);
  // Primary-language fallback when a requested locale returns zero entries
  if (opts.locale && (!Array.isArray(data.entries) || data.entries.length === 0)) {
    data = await fetchJson(buildDeliveryUrl({ ...queryOpts, locale: "" }), opts.contentKey);
  }
  return data;
}

function renderAuthorLabel(authorVal) {
  if (!authorVal) return "";
  if (typeof authorVal === "string") return authorVal;
  if (typeof authorVal === "object" && authorVal.values && authorVal.values.name) {
    return String(authorVal.values.name);
  }
  return authorVal.slug ? String(authorVal.slug) : "";
}

function renderIndexHtml(data) {
  const colName = escapeHtml(data.collection?.name || data.collection?.slug || "Collection");
  const locale = escapeHtml(data.locale || (data.locales && data.locales[0]) || "default");
  const pg = data.pagination;
  const pgText = pg ? `Page ${pg.page} / ${pg.pageCount} (${pg.total} total)` : "";

  const cards = (data.entries || [])
    .map((entry) => {
      const title = escapeHtml(entry.values?.title || entry.slug);
      const author = escapeHtml(renderAuthorLabel(entry.values?.author));
      const price =
        entry.values?.price !== undefined ? `<span>${escapeHtml(entry.values.price)}</span>` : "";
      return `<li><a href="./${escapeHtml(entry.slug)}.html">${title}</a>${author ? ` — ${author}` : ""}${price ? ` (${price})` : ""}</li>`;
    })
    .join("\n      ");

  return `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><title>${colName}</title></head>
<body>
  <main>
    <h1>${colName}</h1>
    <p>Locale: <strong>${locale}</strong>${pgText ? ` · ${escapeHtml(pgText)}` : ""}</p>
    <ul>
      ${cards}
    </ul>
  </main>
</body>
</html>
`;
}

function renderEntryHtml(data, entry) {
  const colName = escapeHtml(data.collection?.name || data.collection?.slug || "Collection");
  const title = escapeHtml(entry.values?.title || entry.slug);
  const author = escapeHtml(renderAuthorLabel(entry.values?.author));
  const price =
    entry.values?.price !== undefined ? `<p>Price: ${escapeHtml(entry.values.price)}</p>` : "";
  const published = entry.publishedAt ? `<p>Published: ${escapeHtml(entry.publishedAt)}</p>` : "";

  return `<!doctype html>
<html lang="${escapeHtml(data.locale || "en")}">
<head><meta charset="utf-8"><title>${title} | ${colName}</title></head>
<body>
  <main>
    <p><a href="./index.html">&larr; Back to ${colName}</a></p>
    <h1>${title}</h1>
    ${author ? `<p>Author: ${author}</p>` : ""}
    ${price}
    ${published}
  </main>
</body>
</html>
`;
}

async function buildSite(options = {}) {
  const outDir = options.outDir || path.join(__dirname, "dist");
  const data = await loadCollectionData({
    mode: options.mode || (options.contentKey ? "live" : "fixture"),
    fixturePath: options.fixturePath,
    baseUrl: options.baseUrl || "https://perqz.in",
    contentKey: options.contentKey || "",
    slug: options.slug || "articles",
    fields: options.fields || ["title", "price", "author"],
    populate: options.populate || "author",
    sort: options.sort || "price:desc",
    page: options.page || 1,
    pageSize: options.pageSize || 25,
    locale: options.locale || "ta",
  });

  fs.mkdirSync(outDir, { recursive: true });
  const indexHtml = renderIndexHtml(data);
  fs.writeFileSync(path.join(outDir, "index.html"), indexHtml, "utf8");

  const files = ["index.html"];
  for (const entry of data.entries || []) {
    const fileName = `${entry.slug}.html`;
    fs.writeFileSync(path.join(outDir, fileName), renderEntryHtml(data, entry), "utf8");
    files.push(fileName);
  }

  return { outDir, files, entryCount: (data.entries || []).length };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const mode = args.includes("--fixture") ? "fixture" : undefined;
  // standards-ok: env-documented standalone example configuration documented in README.md
  const contentKey = process.env.PERQZ_CONTENT_KEY || "";
  // standards-ok: env-documented standalone example configuration documented in README.md
  const baseUrl = process.env.PERQZ_API_URL || "https://perqz.in";
  // standards-ok: env-documented standalone example configuration documented in README.md
  const slug = process.env.PERQZ_COLLECTION_SLUG || "articles";
  // standards-ok: env-documented standalone example configuration documented in README.md
  const locale = process.env.PERQZ_LOCALE || "ta";

  buildSite({ mode, contentKey, baseUrl, slug, locale })
    .then((res) => {
      console.log(`[content-static-site] built ${res.files.length} HTML files into ${res.outDir}`);
    })
    .catch((err) => {
      console.error("[content-static-site] build failed:", err);
      process.exit(1);
    });
}

module.exports = { buildDeliveryUrl, buildSite, escapeHtml };
