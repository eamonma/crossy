// The months a crew's puzzles were solved in, by the reader's own calendar and time zone, and what each is called. A
// month is told by a time near its first, so that later ones are larger, whatever months that calendar has. The twin of
// the iPhone's FloorMonths. Pure.
const DAY = 86_400_000;

export interface Reader {
  readonly locale?: string;
  readonly timeZone?: string;
  readonly calendar?: string;
}

export class Months {
  private readonly key: Intl.DateTimeFormat;
  private readonly year: Intl.DateTimeFormat;
  private readonly own: Intl.DateTimeFormat;
  private readonly whole: Intl.DateTimeFormat;
  /** Each month that was asked for. The same one is always the same number. */
  private readonly known = new Map<string, number>();

  /** With nothing said, whoever has this browser. */
  constructor({ locale, ...asked }: Reader = {}) {
    const has = new Intl.DateTimeFormat(locale, asked).resolvedOptions();
    const by = { timeZone: has.timeZone, calendar: has.calendar };
    const month = { ...by, month: "long" } as const;
    this.key = new Intl.DateTimeFormat("en", {
      ...{ ...month, year: "numeric", era: "short" },
    });
    this.year = new Intl.DateTimeFormat("en", {
      ...{ ...by, year: "numeric", era: "short" },
    });
    this.own = new Intl.DateTimeFormat(locale, month);
    this.whole = new Intl.DateTimeFormat(locale, { ...month, year: "numeric" });
  }

  /** The month a puzzle was solved in. Null for a day that cannot be read. */
  of(iso: string): number | null {
    let at = Date.parse(iso);
    if (Number.isNaN(at)) return null;
    const key = this.key.format(at);
    const known = this.known.get(key);
    if (known !== undefined) return known;
    while (this.key.format(at - DAY) === key) at -= DAY;
    this.known.set(key, at);
    return at;
  }

  /** "October", and with its year once that is over. */
  name(month: number, now = new Date()): string {
    const isThis = this.year.format(month) === this.year.format(now);
    return (isThis ? this.own : this.whole).format(month);
  }
}

/** Every month there is, the first of them first. */
export const monthsIn = (all: readonly (number | null)[]): readonly number[] =>
  [...new Set(all)].filter((month) => month !== null).sort((a, b) => a - b);
