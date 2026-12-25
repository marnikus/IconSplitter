// perf/when.ts — moments and lengths of time as the performance popup writes them (2026-12-25).
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric" });
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Sat 19" */
export const dayText = (at: number): string => DAY.format(at).replace(",", "");
/** "19 Dec" */
export const dateText = (at: number): string => DATE.format(at);
/** "19 Dec 2026" */
export const yearText = (at: number): string => YEAR.format(at);
/** "Dec 2026" */
export const monthText = (at: number): string => MONTH.format(at);
/** "14:30" */
export const clockText = (at: number): string => CLOCK.format(at);
/** "Tue 22 Dec 14:00" */
export const momentText = (at: number): string => `${dayText(at)} ${dateText(at).split(" ")[1]} ${clockText(at)}`;

/** "today 16:20", "yesterday 09:05", else the full moment. */
export function lastText(at: number, now = Date.now()): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (at >= midnight) return `today ${clockText(at)}`;
  return at >= new Date(midnight - 1).setHours(0, 0, 0, 0) ? `yesterday ${clockText(at)}` : momentText(at);
}

/** "10 min", "1 h 10 min", "2 h" */
export function lengthText(ms: number): string {
  const minutes = Math.round(ms / 60_000), hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : "", rest > 0 || hours === 0 ? `${rest} min` : ""].filter((t) => t !== "").join(" ");
}
