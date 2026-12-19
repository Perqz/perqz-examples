# Perqz Content Delivery API Clients (TypeScript, Python & Go)

Zero-dependency typed clients for the read-only Perqz Content Delivery API (`/api/content/v1/*`), matching `docs/content-api/openapi.yaml`.

## Features

- **Auto-pagination**:
  - TypeScript: `for await (const entry of client.iterCollection("articles", opts))`
  - Python: `for entry in client.iter_collection("articles", ...):`
  - Go: `it := client.IterCollection(ctx, "articles", opts); for it.Next() { entry := it.Entry() }`
- **Automatic retry with exponential backoff + jitter**:
  - Retries `429` and `5xx` responses up to `maxRetries` (default `3`, base `250ms`, max `5000ms`), never retrying other `4xx` client errors.
- **Typed errors**:
  - All three clients surface `ContentApiError` with `status`, `code`, and `message`.

## TypeScript (`ts/`)

```bash
cd examples/content-api-client/ts
../../node_modules/.bin/tsc -p tsconfig.json --noEmit
../../node_modules/.bin/tsc -p tsconfig.json
node --test dist/test/client.test.js
```

## Python (`py/`)

```bash
cd examples/content-api-client/py
python -m unittest test_client.py
```

## Go (`go/`)

```bash
cd examples/content-api-client/go
go vet ./...
go test -v ./...
```

## SDK Parity & Conformance (`conformance/`)

All three clients (TypeScript, Python, Go) are verified against the shared canonical request/response vectors in `conformance/vectors.json`:

- Query encoding (`locale`, `populate`, `fields`, `sort`, `page`, `pageSize`, `filters[<field>][<op>]`)
- Collection response normalization (`locale`, `entries`, `pagination`)
- Error envelope mapping (`ContentApiError` with `status`, `code`, `message`)

Run conformance tests across all three SDKs:

```bash
# TypeScript
cd examples/content-api-client/ts && ../../../node_modules/.bin/tsc -p tsconfig.json && node --test dist/test/conformance.test.js
# Python
cd examples/content-api-client/py && python -m unittest test_conformance.py
# Go
cd examples/content-api-client/go && go test -v -run TestSDKConformanceVectors ./...
```
