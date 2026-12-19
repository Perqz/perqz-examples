# Content API static menu site starter

A two-file (`index.html` + `menu.js`) static website that renders a business's published menu or catalogue from the read-only Brand by Perqz Content API (`v1`).

- No framework, no bundler, no build step.
- No secrets (uses a read-only `pzc_...` content key), no analytics, no external CDNs.
- Applies the business's brand colours, displays sections and active items/prices, and handles every documented Content API error code.

## Setup

1. Open your workspace and go to **Integrations > Content API**.
2. Click **Create content key**, name it after this website, and list the website origins allowed to use it:
   - For local testing: `http://localhost:3000`
   - For your live domain: `https://your-site.example`
3. Copy the `pzc_...` key (shown once) and paste it into `CONFIG.contentKey` at the top of `menu.js`.
4. Ensure **Menu & ordering** is switched on in **Plugins** and at least one menu or catalogue item is marked active.

## Run locally

Serve the folder over HTTP (browsers do not send a real `Origin` from `file://`):

```bash
# Using Python 3
python -m http.server 3000

# Or Node
npx serve -l 3000 .
```

Then open `http://localhost:3000`.

## Deploy anywhere static

Upload `index.html` and `menu.js` to any static host (Cloudflare Pages, Netlify, Vercel, GitHub Pages, object storage, or Nginx), and add that live `https://...` origin to your content key's allowed websites list.

## Notes

- Responses are cached for up to 60 seconds (`Cache-Control: private, max-age=60`). Price or menu updates show within a minute.
- Full API reference: `/docs/content-api` (OpenAPI 3.1: `/api/content/v1/openapi.json`, TypeScript types: `/api/content/v1/types.d.ts`).
