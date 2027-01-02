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

export const isoDay = (day: Date | null): string | null =>
  day === null ? null : day.toISOString().slice(0, 10);
