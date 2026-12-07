import { canonicalUrl } from "./urlFilter";

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "item"
  );
}

/**
 * The key an opportunity is stored under. Its own link when the page gives one; otherwise the page URL,
 * plus a fragment from the name when several opportunities on one page would otherwise collide.
 */
export function opportunityKeys(pageUrl: string, items: { link: string | null; opportunity_name: string }[]): string[] {
  const resolved = items.map((i) => {
    if (!i.link) return null;
    try {
      return canonicalUrl(new URL(i.link, pageUrl).toString());
    } catch {
      return null;
    }
  });
  const base = canonicalUrl(pageUrl) ?? pageUrl;
  const counts = new Map<string, number>();
  for (const r of resolved) {
    const k = r ?? base;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const used = new Set<string>();
  return resolved.map((r, idx) => {
    const k = r ?? base;
    let key = (counts.get(k) ?? 0) > 1 ? `${k}#${slug(items[idx]!.opportunity_name)}` : k;
    for (let n = 2; used.has(key); n++) key = `${k}#${slug(items[idx]!.opportunity_name)}-${n}`;
    used.add(key);
    return key;
  });
}
