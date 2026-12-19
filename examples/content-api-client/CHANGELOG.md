# Changelog

## 2026-12-16

- Added zero-dependency TypeScript client (`ts/src/types.ts`, `ts/src/client.ts`, `ts/test/client.test.ts`) and stdlib-only Python client (`py/client.py`, `py/test_client.py`) for the read-only Content Delivery API (`/api/content/v1/*`).
- Added shared delivery response fixtures (`fixtures/delivery-responses.json`) verified by both TS and Python test suites.

## 2026-12-16 (Go SDK client)

- Added zero-dependency Go client (`go/go.mod`, `go/types.go`, `go/client.go`, `go/client_test.go`) covering the read-only Content Delivery API endpoints, `pzc_` bearer auth, query builders, and shared fixture tests against `fixtures/delivery-responses.json`.
- Updated `README.md` with Go verification instructions.

## 2026-12-16 (SDK pagination & retry parity)

- Added lazy auto-pagination iterators (`iterCollection` in TS, `iter_collection` in Python, `IterCollection` in Go) walking `pagination.page` / `pagination.pageCount` across pages.
- Added exponential backoff + jitter retries on `429` and `5xx` responses (default `maxRetries=3`, `baseDelayMs=250`, `maxDelayMs=5000`), never retrying `4xx` errors.
- Added `fixtures/multi-page.json` and in-process HTTP mock tests in TS, Python, and Go verifying multi-page iteration, `429 -> 200` retry recovery, and `400` no-retry behavior.

## 2026-12-16 (SDK conformance vectors)

- Added shared canonical conformance vectors (`conformance/vectors.json`) covering query encoding, collection response normalization, and `ContentApiError` envelope mapping.
- Added conformance tests in TypeScript (`ts/test/conformance.test.ts`), Python (`py/test_conformance.py`), and Go (`go/conformance_test.go`).
- Documented SDK parity and conformance commands in `README.md`.
