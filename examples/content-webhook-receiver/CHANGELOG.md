# Changelog

## 2026-12-16

- Added standalone zero-dependency webhook receiver (`server.js`, `verify.js`, `package.json`, `test.js`, `README.md`) validating Stripe-style `X-Perqz-Signature` (`t=<unixSeconds>,v1=<hex>`) over raw request body bytes with a 300s replay window and `crypto.timingSafeEqual`.

## 2026-12-16 (multi-language + conformance)

- Added Python stdlib reference receiver (`py/verify.py`, `py/server.py`, `py/test_receiver.py`) and Go stdlib reference receiver (`go/go.mod`, `go/verify.go`, `go/main.go`, `go/verify_test.go`).
- Extended `scripts/test-content-fn-contract.cjs` with 6x3 cross-language conformance checks asserting identical accept/reject verdicts across Node, Python, and Go.
- Verification: Node `test.js` (1/1 pass), Python `unittest` (1/1 pass), Go `go test` (`TestReceiverHMAC` pass), and `node scripts/test-content-fn-contract.cjs` (all assertions + 6x3 cross-language conformance passed).

## 2026-12-16 (golden vectors fixture + platform signer round-trip)

- Added shared golden-vector fixture `fixtures/vectors.json` (10 vectors covering `accepted`, `bad_signature`, `expired`, `missing_signature`, and `malformed`).
- Wired Node (`test.js`), Python (`py/test_receiver.py`), Go (`go/verify_test.go`), and `scripts/test-content-fn-contract.cjs` to validate against `fixtures/vectors.json`.
- Added a `lib/developer/signing.ts` (`signPayload` / `verifySignature`) round-trip check in `scripts/test-content-fn-contract.cjs` without modifying `signing.ts`.
