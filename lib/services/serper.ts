import { config } from "../config";
import type { SearchProvider, SearchResult } from "./types";

interface SerperResponse {
  organic?: { title?: string; link?: string; snippet?: string }[];
  message?: string;
}

export class SerperError extends Error {}

/** Google results via serper.dev. `num` is rounded up to Serper's page sizes (10, 20, … 100). */
export function serperSearch(apiKey = config.serperApiKey()): SearchProvider {
  return {
    async search(query, num, signal): Promise<SearchResult[]> {
      const size = Math.min(100, Math.max(10, Math.ceil(num / 10) * 10));
      const res = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ q: query, num: size }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
      });
      const body = (await res.json().catch(() => ({}))) as SerperResponse;
      if (!res.ok) {
        const msg = body.message ?? res.statusText;
        if (res.status === 401 || res.status === 403) throw new SerperError(`Serper rejected the API key (${res.status}): ${msg}`);
        throw new SerperError(`Serper search failed (${res.status}): ${msg}`);
      }
      return (body.organic ?? [])
        .filter((r): r is Required<typeof r> => !!r.link)
        .slice(0, num)
        .map((r) => ({ title: r.title ?? "", link: r.link, snippet: r.snippet ?? "" }));
    },
  };
}
