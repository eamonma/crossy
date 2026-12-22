// Which of a puzzle's automatic and restore versions go as they age (design/studio/ARCHITECTURE.md
// section 4.4). Pure: the caller loads, passes the time, and deletes.

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;

export const KEPT_MAX = 50;

export interface Dated {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * The newest of each stretch, for one length of stretch at each age: everything for a day, hourly
 * for a week, daily for a month, weekly after. The stretches are fixed on the clock and each fits
 * inside the next, so thinning often keeps what thinning once would. `share` shortens every span.
 */
function newestOfEach(
  newestFirst: readonly Dated[],
  now: number,
  share: number,
): Dated[] {
  const seen = new Set<string>();
  return newestFirst.filter(({ id, createdAt }) => {
    const at = createdAt.getTime();
    const age = now - at;
    const stretch =
      age <= DAY * share
        ? null
        : age <= WEEK * share
          ? HOUR
          : age <= MONTH * share
            ? DAY
            : WEEK;
    const key =
      stretch === null ? id : `${stretch}/${Math.floor(at / stretch)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The ids to delete. Past the most a puzzle keeps, every span is halved until few enough are left,
 * so a busy day costs detail and never the older history. After that the oldest go.
 */
export function thinned(versions: readonly Dated[], now: Date): string[] {
  const newestFirst = [...versions].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  let kept = newestOfEach(newestFirst, now.getTime(), 1);
  for (let share = 1 / 2; kept.length > KEPT_MAX && share > 1 / 100; share /= 2)
    kept = newestOfEach(newestFirst, now.getTime(), share);
  const keep = new Set(kept.slice(0, KEPT_MAX).map(({ id }) => id));
  return newestFirst.filter(({ id }) => !keep.has(id)).map(({ id }) => id);
}
