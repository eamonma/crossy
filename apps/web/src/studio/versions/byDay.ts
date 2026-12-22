// Versions under the day they were kept, as the maker's own clock and calendar have it.
import { Copy } from "@crossy/copy/studio";
import type { Version } from "../contracts";

const words = Copy.studioVersions;

export interface Day {
  readonly name: string;
  readonly versions: readonly Version[];
}

const dayOf = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

export function byDay(versions: readonly Version[], now: number): Day[] {
  const today = dayOf(now);
  // From noon: a day before midnight is not always 24 hours long.
  const yesterday = dayOf(today - 12 * 60 * 60 * 1000);
  const nameOf = (day: number): string => {
    if (day >= today) return words.today;
    if (day === yesterday) return words.yesterday;
    const sameYear =
      new Date(day).getFullYear() === new Date(now).getFullYear();
    return new Intl.DateTimeFormat("en", {
      weekday: "long",
      month: "long",
      day: "numeric",
      ...(!sameYear && { year: "numeric" }),
    }).format(day);
  };
  const days = new Map<string, Version[]>();
  for (const version of versions) {
    const name = nameOf(dayOf(version.keptAt));
    days.set(name, [...(days.get(name) ?? []), version]);
  }
  return [...days].map(([name, kept]) => ({ name, versions: kept }));
}

/** The time of day, as the maker's place writes it. */
export const timeOf = (time: number): string =>
  new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(time);
