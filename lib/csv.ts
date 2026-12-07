/** Minimal CSV helpers for website import (name + url). No external parser. */

export type CsvRow = Record<string, string>;

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/** Parse a small CSV into objects keyed by normalised header names. */
export function parseCsv(text: string): { headers: string[]; rows: CsvRow[] } {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = splitCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const rows: CsvRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    if (cells.every((c) => !c)) continue;
    const row: CsvRow = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    rows.push(row);
  }
  return { headers, rows };
}

/**
 * Hostname without www and without the public suffix (.com, .co.uk, .vn, …).
 * e.g. https://www.gatesfoundation.org/x → "gatesfoundation"
 */
export function nameFromUrl(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
  host = host.replace(/^www\./, "");
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? host;
  const secondLevel = new Set(["co", "com", "org", "net", "gov", "ac", "edu"]);
  const last = parts[parts.length - 1]!;
  const prev = parts[parts.length - 2]!;
  if (parts.length >= 3 && secondLevel.has(prev) && last.length <= 3) {
    return parts.slice(0, -2).join(".");
  }
  return parts.slice(0, -1).join(".");
}

export function pickNameUrl(row: CsvRow): { name: string; url: string } | null {
  const name =
    row.name?.trim() ||
    row.title?.trim() ||
    row.website?.trim() ||
    row.site?.trim() ||
    "";
  const url =
    row.url?.trim() ||
    row.address?.trim() ||
    row.link?.trim() ||
    row.href?.trim() ||
    "";
  if (!url) return null;
  return { name: name || nameFromUrl(url), url };
}
