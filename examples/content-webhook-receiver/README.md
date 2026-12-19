# Perqz Content-Function Webhook Receiver (Example)

Standalone, zero-dependency Node 20 HTTP receiver that validates `X-Perqz-Signature` (`t=<unixSeconds>,v1=<hex>`) over the exact raw request body bytes, enforces a 300-second replay window, and logs verified content-function deliveries.

## Run

```bash
cd examples/content-webhook-receiver
PERQZ_WEBHOOK_SECRET="your-function-secret" PORT=4005 npm start
```

## Test

```bash
cd examples/content-webhook-receiver
npm test
```

## Manual `curl` Verification

```bash
SECRET="whsec_demo"
NOW=$(date +%s)
BODY='{"id":"11111111-1111-4111-8111-111111111111","event":"entry.published","created":"2026-12-16T00:00:00Z","data":{"businessCode":"acme","collection":"posts","entrySlug":"hello","entryId":"ent_1","status":"published","at":"2026-12-16T00:00:00Z"}}'
SIG=$(node -e "const c=require('crypto');console.log(c.createHmac('sha256',process.argv[1]).update(process.argv[2]+'.'+process.argv[3]).digest('hex'))" "$SECRET" "$NOW" "$BODY")

curl -i -X POST http://127.0.0.1:4005/ \
  -H "Content-Type: application/json" \
  -H "User-Agent: Perqz-Content-Functions/1.0" \
  -H "X-Perqz-Event: entry.published" \
  -H "X-Perqz-Delivery: 11111111-1111-4111-8111-111111111111" \
  -H "X-Perqz-Signature: t=${NOW},v1=${SIG}" \
  --data-binary "$BODY"
```

## Python & Go Reference Receivers

- **Python (stdlib only):**
  ```bash
  cd examples/content-webhook-receiver/py
  python -m unittest test_receiver.py
  PERQZ_WEBHOOK_SECRET="your-function-secret" PORT=4006 python server.py
  ```
- **Go (stdlib only):**
  ```bash
  cd examples/content-webhook-receiver/go
  go test -v ./...
  PERQZ_WEBHOOK_SECRET="your-function-secret" PORT=4007 go run .
  ```
- **Cross-language conformance (Node + Python + Go):**
  ```bash
  node scripts/test-content-fn-contract.cjs
  ```
