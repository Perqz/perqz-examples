// Brand by Perqz Content API static menu starter.
// No framework, no build step, no external CDNs, no analytics.
//
// 1. Create a read-only content key in Workspace > Integrations > Content API.
// 2. Restrict the key to this site's origin (e.g. https://myshop.example or http://localhost:3000).
// 3. Paste your key below and open index.html over HTTP(S).
const CONFIG = {
  apiOrigin: "https://perqz.in",
  contentKey: "pzc_replace_with_your_content_key",
};

/** Friendly messages for every documented Content API v1 error code. */
const ERROR_MESSAGES = {
  missing_key:
    "No content key is configured yet. Paste your pzc_ key into CONFIG.contentKey in menu.js.",
  invalid_key:
    "This content key is invalid or was revoked. Create a fresh key in Workspace > Integrations > Content API.",
  origin_not_allowed:
    "This website address is not on the key's allowed list. Add this site's origin in Workspace > Integrations > Content API.",
  not_found:
    "This business could not be found. Check that the content key belongs to an active workspace.",
  content_not_published:
    "This menu is currently offline because Menu & ordering is switched off in the workspace.",
  unknown_collection:
    "That collection does not exist for this business. Check the collection slug against the /collections list.",
  rate_limited: "Too many menu requests right now. Please wait a minute and refresh the page.",
  network_error: "Could not reach the menu server. Check your connection and try again.",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed) ? trimmed : null;
}

function safeUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function slugify(value, index) {
  const base = String(value || "section")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `section-${base || index}`;
}

function formatPrice(item, currency, menuStyle) {
  if (item.price == null || menuStyle === "enquiry") {
    return `<span class="item-price">Price on request</span>`;
  }
  const symbol = currency === "INR" ? "&#8377;" : `${escapeHtml(currency)} `;
  const formatted = Number(item.price).toLocaleString("en-IN");
  const hasMrp = typeof item.mrp === "number" && item.mrp > Number(item.price);
  const mrpHtml = hasMrp
    ? `<span class="item-mrp">${symbol}${Number(item.mrp).toLocaleString("en-IN")}</span>`
    : "";
  return `<span class="item-price">${symbol}${formatted}${mrpHtml}</span>`;
}

function friendlyErrorMessage(code, fallback) {
  if (code && Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) {
    return ERROR_MESSAGES[code];
  }
  return fallback || ERROR_MESSAGES.network_error;
}

function renderErrorHtml(code, fallbackMessage) {
  const msg = friendlyErrorMessage(code, fallbackMessage);
  const codeLine = code
    ? `<p style="margin-top:0.5rem;font-size:0.8rem">Error code: <code>${escapeHtml(code)}</code></p>`
    : "";
  return `<div class="status-box is-error" role="alert"><h1>Menu unavailable</h1><p>${escapeHtml(msg)}</p>${codeLine}</div>`;
}

/**
 * Pure renderer: turns Content API v1 `/business` and `/items` JSON into safe HTML.
 * Exported for Node tests (scripts/test-content-starter.cjs).
 */
function renderMenuHtml({ businessData, itemsData }) {
  const business =
    (businessData && businessData.business) || (itemsData && itemsData.business) || {};
  const branding = business.branding || {};
  const primary = safeColor(branding.primaryColour);
  const accent = safeColor(branding.accentColour) || primary;
  const styleVars = [
    primary ? `--brand-primary:${primary}` : "",
    accent ? `--brand-accent:${accent}` : "",
  ]
    .filter(Boolean)
    .join(";");

  const logoUrl = safeUrl(business.logoUrl);
  const websiteUrl = safeUrl(business.websiteUrl);
  const area = business.location && business.location.area ? String(business.location.area) : "";
  const currency = (itemsData && itemsData.currency) || "INR";
  const menuStyle = (itemsData && itemsData.menuStyle) || business.menuStyle || "catalog";
  const sections = (itemsData && Array.isArray(itemsData.sections) ? itemsData.sections : []) || [];

  const logoHtml = logoUrl
    ? `<img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(business.name || "Business")} logo" />`
    : "";

  const metaParts = [business.sector, area].filter(Boolean).map(escapeHtml);
  const metaHtml = metaParts.length ? `<p class="brand-meta">${metaParts.join(" · ")}</p>` : "";

  const orderLinkHtml = websiteUrl
    ? `<a class="order-link" href="${escapeHtml(websiteUrl)}" rel="noopener noreferrer">Open live menu</a>`
    : "";

  const navHtml =
    sections.length > 1
      ? `<nav class="section-nav" aria-label="Menu sections">${sections
          .map(
            (s, idx) =>
              `<a class="section-pill" href="#${escapeHtml(slugify(s.name, idx))}">${escapeHtml(s.name)}</a>`,
          )
          .join("")}</nav>`
      : "";

  const sectionsHtml = sections.length
    ? sections
        .map((section, idx) => {
          const id = slugify(section.name, idx);
          const items = Array.isArray(section.items) ? section.items : [];
          const cards = items
            .map((item) => {
              const imgUrl = safeUrl(item.imageUrl);
              const imgHtml = imgUrl
                ? `<img class="item-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />`
                : "";
              const descHtml = item.description
                ? `<p class="item-desc">${escapeHtml(item.description)}</p>`
                : "";
              const unitHtml =
                item.unit &&
                !String(item.name || "")
                  .toLowerCase()
                  .includes(String(item.unit).toLowerCase())
                  ? `<p class="item-desc">${escapeHtml(item.unit)}</p>`
                  : "";
              return `<li class="item-card">${imgHtml}<div class="item-head"><h3 class="item-name">${escapeHtml(item.name)}</h3>${formatPrice(item, currency, menuStyle)}</div>${unitHtml}${descHtml}</li>`;
            })
            .join("");
          return `<section class="menu-section" id="${escapeHtml(id)}"><h2>${escapeHtml(section.name)}</h2><ul class="item-grid">${cards}</ul></section>`;
        })
        .join("")
    : `<div class="status-box"><h2>No published items yet</h2><p>Items marked active in the workspace will appear here.</p></div>`;

  return `<div class="menu-root"${styleVars ? ` style="${escapeHtml(styleVars)}"` : ""}><header class="site-header"><div class="brand-id">${logoHtml}<div>${business.kind ? `<p class="brand-kind">${escapeHtml(business.kind)}</p>` : ""}<h1 class="brand-name">${escapeHtml(business.name || "Menu")}</h1>${metaHtml}</div></div>${orderLinkHtml}</header>${navHtml}${sectionsHtml}<footer>Published via the read-only Brand by Perqz Content API (v1).</footer></div>`;
}

async function fetchJson(url, contentKey) {
  const res = await fetch(url, {
    headers: { "X-Perqz-Key": contentKey },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body && body.error && body.error.code ? String(body.error.code) : "network_error";
    const message = body && body.error && body.error.message ? String(body.error.message) : null;
    const err = new Error(message || code);
    err.code = code;
    throw err;
  }
  return body;
}

function applyDocumentBranding(businessData) {
  if (typeof document === "undefined") return;
  const business = businessData && businessData.business;
  if (!business) return;
  if (business.name) document.title = `${business.name} — Menu`;
  const branding = business.branding || {};
  const primary = safeColor(branding.primaryColour);
  const accent = safeColor(branding.accentColour) || primary;
  if (primary) document.documentElement.style.setProperty("--brand-primary", primary);
  if (accent) document.documentElement.style.setProperty("--brand-accent", accent);
  const favicon = safeUrl(branding.faviconUrl);
  if (favicon) {
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = favicon;
  }
}

async function init() {
  if (typeof document === "undefined") return;
  const root = document.getElementById("app");
  if (!root) return;

  const key = String(CONFIG.contentKey || "").trim();
  if (!key || key === "pzc_replace_with_your_content_key") {
    root.innerHTML = renderErrorHtml("missing_key");
    return;
  }

  const origin = String(CONFIG.apiOrigin || "").replace(/\/+$/, "");
  try {
    const [businessData, itemsData] = await Promise.all([
      fetchJson(`${origin}/api/content/v1/business`, key),
      fetchJson(`${origin}/api/content/v1/items`, key),
    ]);
    applyDocumentBranding(businessData);
    root.innerHTML = renderMenuHtml({ businessData, itemsData });
  } catch (err) {
    const code = err && err.code ? err.code : "network_error";
    root.innerHTML = renderErrorHtml(code, err && err.message);
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    void init();
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CONFIG,
    ERROR_MESSAGES,
    escapeHtml,
    safeColor,
    safeUrl,
    formatPrice,
    friendlyErrorMessage,
    renderErrorHtml,
    renderMenuHtml,
  };
}
