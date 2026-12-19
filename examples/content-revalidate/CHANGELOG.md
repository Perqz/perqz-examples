# Changelog

## 2026-12-16

- Added zero-dependency content revalidation example (`examples/content-revalidate/`): in-memory delivery API cache (`GET /collections/<slug>`) with HMAC-verified `POST /webhook/revalidate` invalidation reusing `examples/content-webhook-receiver/verify.js`.
- Added `node --test` smoke test (`test.js`) verifying cache HIT/MISS, `401` on invalid signature, and cache invalidation + fresh fetch on valid `X-Perqz-Signature`.
