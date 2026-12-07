/**
 * Cheap structural filter for search results. It only removes URLs that cannot be a funding page;
 * judging relevance is the triage stage's job, so keep these lists short.
 */

const NON_CONTENT_SEGMENTS = [
  "about",
  "about-us",
  "contact",
  "contact-us",
  "privacy",
  "privacy-policy",
  "cookies",
  "cookie-policy",
  "terms",
  "login",
  "signin",
  "sign-in",
  "register",
  "tag",
  "tags",
  "category",
  "categories",
];

const BINARY_EXTENSIONS = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|gz|jpe?g|png|gif|webp|svg|mp3|mp4|mov|avi)$/i;

const TRACKING_PARAMS = /^(utm_[a-z]+|gclid|fbclid|mc_cid|mc_eid|_hs(enc|mi))$/i;

/** Canonical form used as the page key: lower-case host, no fragment, no tracking parameters. */
export function canonicalUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
  return u.toString();
}

export type FilterResult = { ok: true; url: string } | { ok: false; reason: string };

export function filterCandidateUrl(raw: string): FilterResult {
  const url = canonicalUrl(raw);
  if (!url) return { ok: false, reason: "not a web address" };
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "");
  if (path === "" && !u.search) return { ok: false, reason: "homepage" };
  if (BINARY_EXTENSIONS.test(path)) return { ok: false, reason: "file download" };
  const segments = path.toLowerCase().split("/").filter(Boolean);
  const hit = segments.find((s) => NON_CONTENT_SEGMENTS.includes(s));
  if (hit) return { ok: false, reason: `non-content page (/${hit})` };
  return { ok: true, url };
}

/** Lower-case host without a leading "www.". */
export function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}
