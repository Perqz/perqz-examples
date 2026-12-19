# Perqz Cloud — App-Author Quickstart

How to structure your repository or container image so **Perqz Cloud** detects, builds, health-checks, and routes HTTPS traffic to your application automatically.

## 1. Choose a Project Layout

Perqz Cloud inspects your repository root and selects a buildpack in priority order (`cloud-agent/src/buildpacks/index.ts`):

| Example Fixture                                                                   | Key Files                                                         | Detected Buildpack | Default Port |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------ | ------------ |
| [examples/cloud-apps/nextjs-stub](../examples/cloud-apps/nextjs-stub/README.md)   | `Dockerfile` (takes precedence even if `package.json` is present) | `dockerfile`       | `3000`       |
| [examples/cloud-apps/node-service](../examples/cloud-apps/node-service/README.md) | `package.json`, `requirements.txt`, or `go.mod` (no `Dockerfile`) | `nixpacks`         | `3000`       |
| [examples/cloud-apps/static-site](../examples/cloud-apps/static-site/README.md)   | `index.html` / static assets only                                 | `static`           | `80`         |

You can also deploy a prebuilt container image directly (`sourceType: "image"` with `imageRef`), skipping git clone and build.

## 2. Port & Health Check Requirements

- Bind your server to `0.0.0.0` on the configured container port (`3000` by default for `dockerfile`/`nixpacks`, `80` for `static`, or your project's configured port).
- Respond with an HTTP `2xx` or `3xx` status at `/` so the Perqz Cloud staging health gate passes before live traffic swaps over.
- If your `Dockerfile` defines a `HEALTHCHECK`, Perqz Cloud waits up to ~30 seconds for `healthy` status before swapping containers; otherwise it checks `Running=true` and polls HTTP `/`.

## 3. Environment Variables & Secrets

- Configure environment variables and secrets in Perqz Cloud for your project.
- At deploy time, variables are injected via a mode-`0600` env file removed immediately after container start, and secret values are redacted from all streamed deploy and container logs.

## 4. Custom Domains & HTTPS

- Attach one or more domains to your project in Perqz Cloud.
- Once the health gate passes, Perqz Cloud provisions automatic HTTPS with hybrid post-quantum TLS (`x25519mlkem768` with `x25519` fallback) via the reverse proxy.
- On a failed swap health check, Perqz Cloud captures the last 200 log lines and automatically rolls back to the previous healthy container image.
