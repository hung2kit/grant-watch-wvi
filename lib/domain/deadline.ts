/**
 * Deadline normalisation. The model returns deadlines in whatever form the page used; comparing raw
 * strings would turn "2026-10-16" vs "16 October 2026" into a false change and a duplicate email.
 */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

const ROLLING = /\b(rolling|ongoing|open until filled|until filled|continuous(ly)?|no (fixed )?deadline|open[- ]ended|year[- ]round|any ?time)\b/i;
const EMPTY = /^\s*(n\/?a|none|null|unknown|not (specified|stated|available|mentioned|listed|provided)|tbd|tba|to be (confirmed|announced|determined)|-+|—)?\s*$/i;

export interface NormalisedDeadline {
  /** YYYY-MM-DD, or null when no date could be read. */
  date: string | null;
  rolling: boolean;
}

function iso(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // e.g. 31 June
  return dt.toISOString().slice(0, 10);
}

/** Every calendar date mentioned in the text, in order of appearance. */
export function extractDates(text: string): string[] {
  const found: { at: number; date: string }[] = [];
  const push = (at: number, date: string | null) => date && found.push({ at, date });
  const t = text.toLowerCase();

  for (const m of t.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})/g)) push(m.index!, iso(+m[1]!, +m[2]!, +m[3]!));
  for (const m of t.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?[\\s\\-/]+${MONTH_RE}[\\s,\\-/]+(\\d{4})`, "g")))
    push(m.index!, iso(+m[3]!, MONTHS[m[2]!.replace(".", "")]!, +m[1]!));
  for (const m of t.matchAll(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, "g")))
    push(m.index!, iso(+m[3]!, MONTHS[m[1]!.replace(".", "")]!, +m[2]!));
  // Numeric day/month/year. Donors in this domain are mostly non-US, so ambiguous dates read as DD/MM.
  for (const m of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) {
    const a = +m[1]!;
    const b = +m[2]!;
    push(m.index!, b > 12 && a <= 12 ? iso(+m[3]!, a, b) : iso(+m[3]!, b, a));
  }
  found.sort((x, y) => x.at - y.at);
  return [...new Set(found.map((f) => f.date))];
}

/**
 * Normalises a deadline string. With several dates (e.g. concept note, then full proposal), the
 * earliest one still ahead of `today` is the one that matters; if all have passed, the latest.
 */
export function normaliseDeadline(raw: string | null | undefined, today: string): NormalisedDeadline {
  if (raw == null || EMPTY.test(raw)) return { date: null, rolling: false };
  const dates = extractDates(raw).sort();
  const rolling = dates.length === 0 && ROLLING.test(raw);
  if (dates.length === 0) return { date: null, rolling };
  const upcoming = dates.find((d) => d >= today);
  return { date: upcoming ?? dates[dates.length - 1]!, rolling: false };
}

/** Whether a free-text field actually says something (used by the evidence guard). */
export function hasValue(v: string | null | undefined): boolean {
  return v != null && !EMPTY.test(v);
}

export function isRollingText(raw: string | null | undefined): boolean {
  return !!raw && ROLLING.test(raw);
}
