import { createHash } from "node:crypto";

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** Fingerprint of a search result. A different hash means the page changed since we last decided on it. */
export function snippetHash(title: string | null | undefined, snippet: string | null | undefined): string {
  return createHash("sha256").update(`${norm(title)}\n${norm(snippet)}`).digest("hex").slice(0, 32);
}
