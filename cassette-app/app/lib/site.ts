/**
 * Canonical public origin of the site, e.g. "https://cassette.example".
 * Set NEXT_PUBLIC_DOMAIN to change it everywhere (canonicals, sitemap,
 * robots, JSON-LD, share links, QR codes). No trailing slash.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_DOMAIN || "https://cassette-share.vercel.app"
).replace(/\/+$/, "");

/** Host only, e.g. "cassette.example", for display text. */
export const SITE_HOST = new URL(SITE_URL).host;
