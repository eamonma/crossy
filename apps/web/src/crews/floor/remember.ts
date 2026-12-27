// Whether this browser has seen that the table's rim turns: it is shown the first few times somebody comes, and
// never again once they have turned it.
const KEY = "crossy.crew.rim";
const TIMES = 3;

type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;

function times(store: Store | undefined): number {
  try {
    return Number(store?.getItem(KEY) ?? 0) || 0;
  } catch {
    // A browser that cannot remember is not shown the same thing for ever.
    return TIMES;
  }
}
function write(n: number, store: Store | undefined): void {
  try {
    store?.setItem(KEY, String(n));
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
