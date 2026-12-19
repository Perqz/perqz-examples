# Perqz Content Revalidation Example

Zero-dependency Node.js server that caches read-only Perqz Content Delivery API (`/api/content/v1/collections/<slug>`) responses in memory and invalidates cached entries when it receives a valid HMAC-signed `X-Perqz-Signature` webhook from Perqz Content Functions.

## Endpoints

- `GET /collections/<slug>` — Returns cached collection JSON (`X-Cache: HIT` or `X-Cache: MISS` on upstream fetch).
- `POST /webhook/revalidate` — Verifies `X-Perqz-Signature` (`t=<sec>,v1=<hmac-sha256>`) over the raw request body using `examples/content-webhook-receiver/verify.js` and invalidates cached entries for `data.collection`.
- `GET /health` — Reports cached collection keys.

## Run & Test

```bash
cd examples/content-revalidate
node --test test.js
```

To run against a live Perqz instance:

```bash
PERQZ_BASE_URL=https://perqz.in \
PERQZ_CONTENT_KEY=pzc_your_key \
PERQZ_WEBHOOK_SECRET=your_webhook_signing_key \
node server.js
```
