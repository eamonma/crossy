// Which night a puzzle was solved, in as few words as say it. A night goes on until four in the morning, so one
// finished at half past midnight is last night's and not today's. Pure.
import { Copy } from "@crossy/copy/web";

const C = Copy.crews.page.together.night;
const HOUR = 3_600_000;
const EVENING = 17;
const NIGHT_ENDS = 4;

const said = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(undefined, options);
  return (at: Date): string => format.format(at);
};
const weekday = said({ weekday: "long" });
const shortWeekday = said({ weekday: "short" });
const day = said({ day: "numeric", month: "long" });
const dayOfYear = said({ day: "numeric", month: "short", year: "numeric" });

/** Days, for telling two apart. */
const count = (at: Date): number =>
  Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / (24 * HOUR);

export function sayWhichNight(completedAt: string, now: Date): string {
  const solved = new Date(completedAt);
  const night = new Date(solved.getTime() - NIGHT_ENDS * HOUR);
  const today = new Date(now.getTime() - NIGHT_ENDS * HOUR);
  const late = solved.getHours() >= EVENING || solved.getHours() < NIGHT_ENDS;
  const ago = count(today) - count(night);
  if (ago <= 0) return late ? C.tonight : C.today;
  if (ago === 1) return late ? C.last : C.yesterday;
  if (ago < 7) return weekday(night);
  if (night.getFullYear() !== today.getFullYear()) return dayOfYear(night);
  return night.getMonth() === today.getMonth()
    ? C.month({ weekday: shortWeekday(night), day: night.getDate() })
    : day(night);
}
