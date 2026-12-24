// What the screens say of a plan (copy/plan.yaml): what is in it, how many are left and when the count
// resets, by the person's own clock.
import type { Limit, LimitName, LimitUsage } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";

const P = Copy.plan;

/** The names of what is counted. A new one does not compile until it has its words. */
export const THINGS: Record<
  LimitName,
  { readonly name: string; readonly count: (args: { count: number }) => string }
> = { slopPuzzles: P.slopPuzzles };

const MINUTE_MS = 60_000;

/** "today" and "tomorrow" with a time of day, or a day after them with its date. */
export interface Moment {
  readonly day: "today" | "tomorrow" | "later" | "before";
  /** 4:10 PM, which stays on one line. */
  readonly time: string;
  /** January 12 */
  readonly date: string;
}

function momentOf(at: Date, now: Date): Moment {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const is = (day: Date): boolean => at.toDateString() === day.toDateString();
  return {
    day: is(now)
      ? "today"
      : is(tomorrow)
        ? "tomorrow"
        : at > now
          ? "later"
          : "before",
    time: new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    })
      .format(at)
      .replace(/\s/g, "\u00a0"),
    date: new Intl.DateTimeFormat(undefined, {
      month: "long",
      day: "numeric",
    }).format(at),
  };
}

/** A moment something will be true from. To the minute after, so at that minute it is. */
export const comes = (at: string, now = new Date()): Moment =>
  momentOf(new Date(Math.ceil(Date.parse(at) / MINUTE_MS) * MINUTE_MS), now);
/** A moment that has been. */
export const was = (at: string, now = new Date()): Moment =>
  momentOf(new Date(at), now);

/** "Resets tomorrow at 10:10 AM", or null while nothing has been used. */
export function sayReset(resetsAt: string | null, now?: Date): string | null {
  if (resetsAt === null) return null;
  const { day, time, date } = comes(resetsAt, now);
  return day === "today"
    ? P.resets.at({ time })
    : day === "tomorrow"
      ? P.resets.tomorrow({ time })
      : P.resets.on({ date });
}

const per = (what: string, hours: number): string =>
  hours === 24
    ? P.per.day({ what })
    : hours === 30 * 24
      ? P.per.month({ what })
      : P.per.hours({ what, hours });

/** "5 a day" */
export const sayEvery = ({ count, hours }: Limit): string =>
  per(String(count), hours);
/** "5 Slop puzzles a day" */
export const sayHas = ({ name, count, hours }: LimitUsage): string =>
  per(THINGS[name].count({ count }), hours);
export const sayLeft = (left: number): string =>
  left === 0 ? P.noneLeft : P.left({ count: left });

/** Short sentences in a row, those there are. A time can end in a full stop of its own: 10:10 a.m. */
export const sentences = (...parts: readonly (string | null)[]): string =>
  parts
    .filter((part) => part !== null)
    .map((part) => (part.endsWith(".") ? part : `${part}.`))
    .join(" ");
