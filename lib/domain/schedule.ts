import { formatInTimeZone, getTimezoneOffset } from "date-fns-tz";
import type { ScheduleSettings } from "../settings";

/** How often the worker asks "is a run due?". */
export const CHECK_INTERVAL_MINUTES = 10;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Calendar date (YYYY-MM-DD) of an instant as seen in `tz`. */
export function localDate(instant: Date, tz: string): string {
  return formatInTimeZone(instant, tz, "yyyy-MM-dd");
}

/** Adds whole calendar days to a YYYY-MM-DD date; month and year ends roll over naturally. */
export function addCalendarDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The instant at which the wall clock in `tz` reads `date time`.
 * - A time that does not exist (spring-forward gap) moves forward by the gap, e.g. 02:30 → 03:30.
 * - A time that occurs twice (fall-back) resolves to the first occurrence.
 */
export function zonedTimeToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  const before = getTimezoneOffset(tz, new Date(naive - 12 * HOUR));
  const after = getTimezoneOffset(tz, new Date(naive + 12 * HOUR));
  const wanted = `${date}T${time}`;
  const matches = [naive - before, naive - after].filter(
    (t) => formatInTimeZone(new Date(t), tz, "yyyy-MM-dd'T'HH:mm") === wanted,
  );
  if (matches.length > 0) return new Date(Math.min(...matches));
  return new Date(naive - before);
}

export interface ScheduleContext {
  /** `scheduled_for` of the most recent scheduled run, if any. Manual runs never count. */
  lastSlot: Date | null;
  /** Used only when there is no scheduled run yet: the first slot is the first HH:MM after this moment. */
  since: Date;
}

function slotOn(date: string, s: ScheduleSettings): Date {
  return zonedTimeToUtc(date, s.at_time, s.timezone);
}

function following(slot: Date, s: ScheduleSettings): Date {
  return slotOn(addCalendarDays(localDate(slot, s.timezone), s.every_n_days), s);
}

/** The next slot in the series, which may already be in the past if a run is overdue. */
export function nextSlot(s: ScheduleSettings, ctx: ScheduleContext): Date {
  if (ctx.lastSlot) return following(ctx.lastSlot, s);
  const today = localDate(ctx.since, s.timezone);
  const t = slotOn(today, s);
  return t.getTime() > ctx.since.getTime() ? t : slotOn(addCalendarDays(today, 1), s);
}

/**
 * The slot a run should be created for right now, or null if nothing is due.
 * When several slots were missed (worker down, schedule re-enabled) only the latest one is returned,
 * so an outage produces one catch-up run rather than a burst.
 */
export function dueSlot(s: ScheduleSettings, ctx: ScheduleContext, now: Date): Date | null {
  if (!s.enabled) return null;
  let slot = nextSlot(s, ctx);
  if (slot.getTime() > now.getTime()) return null;
  // Skip whole missed cycles arithmetically, then settle the remainder against real wall-clock slots.
  const cycles = Math.floor((now.getTime() - slot.getTime()) / (s.every_n_days * DAY));
  if (cycles > 1) slot = slotOn(addCalendarDays(localDate(slot, s.timezone), (cycles - 1) * s.every_n_days), s);
  for (let next = following(slot, s); next.getTime() <= now.getTime(); next = following(slot, s)) slot = next;
  return slot;
}

export interface UpcomingRun {
  at: Date;
  /** True when the slot has passed and the run will start at the next check. */
  overdue: boolean;
}

/** The next `count` runs, for the live preview on the schedule page. Empty when the schedule is off. */
export function upcomingRuns(s: ScheduleSettings, ctx: ScheduleContext, now: Date, count = 3): UpcomingRun[] {
  if (!s.enabled) return [];
  const due = dueSlot(s, ctx, now);
  const out: UpcomingRun[] = [];
  let slot = due ?? nextSlot(s, ctx);
  if (due) out.push({ at: due, overdue: true });
  else out.push({ at: slot, overdue: false });
  while (out.length < count) {
    slot = following(slot, s);
    out.push({ at: slot, overdue: false });
  }
  return out;
}
