import { config } from "../config";
import type { PageFetcher } from "./types";

const MAX_BYTES = 3_000_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Rough HTML → text that keeps headings, list structure and links ("label [absolute-url]"). */
export function htmlToText(html: string, baseUrl: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|footer)\b[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
    const label = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    let abs = href;
    try {
      abs = new URL(decode(href), baseUrl).toString();
    } catch {
      /* keep as is */
    }
    const samePageAnchor = abs.includes("#") && abs.split("#")[0] === baseUrl;
    if (!label || abs.startsWith("javascript:") || abs.startsWith("mailto:") || samePageAnchor) return ` ${label} `;
    return ` ${label} [${abs}] `;
  });
  s = s
    .replace(/<(h[1-6])\b[^>]*>/gi, "\n\n## ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<\/(p|div|section|article|tr|table|ul|ol|h[1-6]|header|main|li|dd|dt)>/gi, "\n")
    .replace(/<t[dh]\b[^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ");
  return decode(s)
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function httpPageFetcher(): PageFetcher {
  return {
    async fetchText(url, maxChars, signal) {
      try {
        const res = await fetch(url, {
          redirect: "follow",
          headers: {
            "User-Agent": `Mozilla/5.0 (compatible; GrantWatch/1.0; +${config.appBaseUrl()})`,
            Accept: "text/html,application/xhtml+xml",
          },
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000),
        });
        if (!res.ok) return null;
        const type = res.headers.get("content-type") ?? "";
        if (!/html|xml|text\/plain/i.test(type)) return null;
        const buf = await res.arrayBuffer();
        const html = new TextDecoder("utf-8").decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
        const text = /html|xml/i.test(type) ? htmlToText(html, res.url || url) : html;
        if (text.length < 200) return null; // likely a JavaScript shell; let the model use web search instead
        return text.length > maxChars ? `${text.slice(0, maxChars)}\n…[truncated]` : text;
      } catch (err) {
        if (signal?.aborted) throw err;
        return null;
      }
    },
  };
}
