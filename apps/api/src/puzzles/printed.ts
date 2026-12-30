// What a puzzle was printed with: its date, number, publisher and editor (DESIGN.md D44). Each translator
// reads the ones its format has. A value the document does not plainly give is null and is never worked
// out from anything else, so a null means that nobody said.
//
// Facts about the puzzle and nothing about a solution (INV-6). Only a room's view says one of them, the
// publisher (PROTOCOL.md section 12, `puzzleFrom`).

export interface Printed {
  /** The day it is dated, `YYYY-MM-DD`, on the publisher's own calendar. */
  readonly date: string | null;
  /** The number its series gave it. */
  readonly number: number | null;
  readonly publisher: string | null;
  readonly editor: string | null;
}

export const NOTHING_PRINTED: Printed = {
  date: null,
  number: null,
  publisher: null,
  editor: null,
};

/** Fixed English names, as the documents and the made-up titles of dailies have them (nyt.ts). */
export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** A day there is on the calendar, held at midnight UTC, or null for 30 February. No clock is read. */
export function calendarDay(
  year: number,
  month: number,
  day: number,
): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date
    : null;
}

const isoDay = (day: Date | null): string | null =>
  day === null ? null : day.toISOString().slice(0, 10);

/** A `YYYY-MM-DD` string as a day, or null. */
export function readIsoDay(raw: unknown): Date | null {
  const match =
    typeof raw === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw) : null;
  return match === null
    ? null
    : calendarDay(Number(match[1]), Number(match[2]), Number(match[3]));
}

export const printedIsoDay = (raw: unknown): string | null =>
  isoDay(readIsoDay(raw));

/**
 * XWord Info's `date`, month first (`12/5/1976`). Read only when the weekday beside it, `dow`, is that
 * day's: then the month cannot be the day.
 */
export function printedUsDay(raw: unknown, weekday: unknown): string | null {
  const match =
    typeof raw === "string"
      ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw)
      : null;
  if (match === null) return null;
  const day = calendarDay(Number(match[3]), Number(match[1]), Number(match[2]));
  return day !== null && WEEKDAYS[day.getUTCDay()] === weekday
    ? isoDay(day)
    : null;
}

const LONDON = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Guardian's `date`, an instant in milliseconds, as the day it was in London then. */
export function printedLondonDay(raw: unknown): string | null {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw <= 0)
    return null;
  const instant = new Date(raw);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = Object.fromEntries(
    LONDON.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return printedIsoDay(`${parts.year}-${parts.month}-${parts.day}`);
}

/** A whole number above zero that a Postgres `integer` holds. */
export const printedNumber = (raw: unknown): number | null =>
  typeof raw === "number" &&
  Number.isInteger(raw) &&
  raw > 0 &&
  raw <= 2_147_483_647
    ? raw
    : null;
