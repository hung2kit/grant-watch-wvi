import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns";

type DateInput = Date | string | null | undefined;

function toDate(d: DateInput): Date | null {
  if (!d) return null;
  const v = typeof d === "string" ? parseISO(d) : d;
  return isValid(v) ? v : null;
}

/** DD MMM YYYY, e.g. 03 Dec 2026. */
export function formatDate(d: DateInput, fallback = "—"): string {
  const v = toDate(d);
  return v ? format(v, "dd MMM yyyy") : fallback;
}

export function formatDateTime(d: DateInput, fallback = "—"): string {
  const v = toDate(d);
  return v ? format(v, "dd MMM yyyy, HH:mm") : fallback;
}

export function formatRelative(d: DateInput, fallback = "never"): string {
  const v = toDate(d);
  if (!v) return fallback;
  if (Math.abs(Date.now() - v.getTime()) < 60_000) return "just now";
  return formatDistanceToNowStrict(v, { addSuffix: true });
}

export function formatDuration(start: DateInput, end: DateInput): string {
  const a = toDate(start);
  const b = toDate(end);
  if (!a || !b) return "—";
  const s = Math.max(0, Math.round((b.getTime() - a.getTime()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function formatUsd(n: number | null | undefined): string {
  if (n == null) return "—";
  return `$${n.toFixed(n < 1 ? 3 : 2)}`;
}
