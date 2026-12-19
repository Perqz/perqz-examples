# Perqz Content Static-Site Build Example (SSG)

Zero-dependency Node 20 static-site generator that reads a collection and its published entries from the read-only Perqz Content Delivery API (`/api/content/v1/collections/{slug}`) and emits static HTML (`index.html` + `<entry>.html`), demonstrating `fields`, `populate`, `sort`, `page`/`pageSize`, and `locale` with primary-language fallback.

## Quickstart (Fixture Mode — No Live Server Needed)

```bash
cd examples/content-static-site
npm run build
npm test
```

Outputs `dist/index.html` and `dist/launch-notes.html` from `../content-api-client/fixtures/delivery-responses.json`.

## Live Mode

```bash
cd examples/content-static-site
PERQZ_CONTENT_KEY="pzc_your_read_key" \
PERQZ_API_URL="https://perqz.in" \
PERQZ_COLLECTION_SLUG="articles" \
PERQZ_LOCALE="ta" \
npm run build
```

If the requested `PERQZ_LOCALE` returns zero entries, the build automatically re-fetches without `locale` to fall back to the business's primary language.
