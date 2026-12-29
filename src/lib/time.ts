/** Dubai is UTC+4 all year, with no daylight saving. */
const OFFSET = 4 * 3600_000;
export const MINUTE = 60_000;
export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
export const MAX_DURATION = 48 * HOUR;
/** A request or pledge that starts "now" would expire instantly, so the owner gets this long to answer. */
export const NOW_GRACE = 30 * MINUTE;

/** Guests can still open their directions for a while after a booking ends, to walk back to the car. */
export const GUEST_LINK_GRACE = 3 * HOUR;

const TZ = "Asia/Dubai";

/** "2026-01-31T19:00" in Dubai → UTC ms. */
export function fromDubaiInput(value: string): number {
  return Date.parse(`${value}:00.000Z`) - OFFSET;
}
/** UTC ms → "2026-01-31T19:00" in Dubai, for datetime-local inputs. */
export function toDubaiInput(ms: number): string {
  return new Date(ms + OFFSET).toISOString().slice(0, 16);
}
export const dubaiDate = (ms: number) => toDubaiInput(ms).slice(0, 10);
export const dubaiMidnight = (ms: number) => fromDubaiInput(`${dubaiDate(ms)}T00:00`);
/** 0 = Sunday. */
export const dubaiWeekday = (ms: number) => new Date(ms + OFFSET).getUTCDay();

const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });

export const formatTime = (ms: number) => timeFmt.format(ms).replace(":00", "").replace(/\s?([ap])\.?m\.?/i, (_, l: string) => `${l.toLowerCase()}m`);
export function formatDay(ms: number, now = Date.now()): string {
  const diff = Math.round((dubaiMidnight(ms) - dubaiMidnight(now)) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return dayFmt.format(ms).replace(",", "");
}
export function formatWindow(start: number, end: number, now = Date.now()): string {
  const s = `${formatDay(start, now)}, ${formatTime(start)}`;
  // Past midnight still reads naturally as "Fri 7pm to 1am".
  if (dubaiDate(start) === dubaiDate(end) || end - start <= 14 * HOUR) return `${s} to ${formatTime(end)}`;
  return `${s} to ${formatDay(end, now)}, ${formatTime(end)}`;
}

export type Preset = "now" | "tonight" | "weekend";
/** The instant the map should show for a preset. */
export function presetInstant(preset: Preset, now: number): number {
  const midnight = dubaiMidnight(now);
  if (preset === "now") return now;
  if (preset === "tonight") return Math.max(now, midnight + 19 * HOUR);
  const day = dubaiWeekday(now); // Weekend = Saturday and Sunday
  const saturday = day === 0 ? midnight : midnight + (6 - day) * DAY;
  return Math.max(now, saturday + 19 * HOUR);
}
