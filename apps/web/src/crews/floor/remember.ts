// Whether this browser has seen the hint that the table's rim turns: it is there the first time somebody comes,
// and never once they have turned it. And whether it has seen a month in the light: until then one comes sooner
// and stays longer (rings.ts).
const KEY = "crossy.crew.rim";
const MONTH = "crossy.crew.month";
const TIMES = 1;

type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;

function times(store: Store | undefined, key = KEY): number {
  try {
    return Number(store?.getItem(key) ?? 0) || 0;
  } catch {
    // A browser that cannot remember is not shown the same thing for ever.
    return TIMES;
  }
}
function write(n: number, store: Store | undefined, key = KEY): void {
  try {
    store?.setItem(key, String(n));
  } catch {
    // Then it is not remembered.
  }
}

export const showsRim = (store: Store | undefined = local()): boolean =>
  times(store) < TIMES;
export const rimShown = (store: Store | undefined = local()): void =>
  write(times(store) + 1, store);
export const rimTurned = (store: Store | undefined = local()): void =>
  write(TIMES, store);

export const isNewToMonths = (store: Store | undefined = local()): boolean =>
  times(store, MONTH) === 0;
export const monthSeen = (store: Store | undefined = local()): void =>
  write(1, store, MONTH);
