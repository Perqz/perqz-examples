# Perqz SDKs, Examples & OpenAPI Docs

[![Sponsor Perqz](https://img.shields.io/badge/Sponsor-Perqz-ea4aaa?logo=githubsponsors)](https://github.com/sponsors/Perqz)

Official zero-dependency SDKs, webhook receivers, starter apps, and API specifications for the **Perqz Content Delivery API** and **Perqz Cloud**.

## Contents

### Content Delivery API & SDKs
- [`examples/content-api-client/`](examples/content-api-client/README.md) — Zero-dependency Content Delivery API clients in **TypeScript**, **Python**, and **Go** (with auto-pagination, retry-with-backoff, and conformance fixtures).
- [`examples/content-webhook-receiver/`](examples/content-webhook-receiver/README.md) — Reference HMAC-SHA256 webhook receivers in **Node.js**, **Python**, and **Go** with shared golden vectors.
- [`examples/content-static-site/`](examples/content-static-site/README.md) — Static site generator example consuming the Content Delivery API.
- [`examples/content-menu-site/`](examples/content-menu-site/README.md) — Public menu site example.
- [`examples/content-revalidate/`](examples/content-revalidate/README.md) — On-demand cache revalidation example triggered by content webhooks.
- [`docs/content-api/openapi.yaml`](docs/content-api/openapi.yaml) — OpenAPI 3.1 specification for the read-only Content Delivery API.

### Perqz Cloud Starter Apps
- [`docs/PERQZ_CLOUD_QUICKSTART.md`](docs/PERQZ_CLOUD_QUICKSTART.md) — Quickstart for deploying apps on Perqz Cloud.
- [`examples/cloud-apps/static-site/`](examples/cloud-apps/static-site/README.md) — Minimal static site bundle.
- [`examples/cloud-apps/node-service/`](examples/cloud-apps/node-service/README.md) — Minimal Node HTTP service.
- [`examples/cloud-apps/nextjs-stub/`](examples/cloud-apps/nextjs-stub/README.md) — Minimal Next.js container app.

## License

Apache License 2.0 — see [LICENSE](LICENSE).
