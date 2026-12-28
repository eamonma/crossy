// The asks somebody has seen in this browser (design/solve/ASKING.md A24), so that none is told of again
// after a reload or in another tab. The server keeps the like for an invitation and not for an ask, whose
// mark stays until its clue is filled in or looked at.
const KEY = "crossy:asks-seen";
/** Far more than wait for anybody. */
export const SEEN_KEPT = 200;

export interface SeenAsks {
  readonly has: (id: string) => boolean;
  readonly add: (ids: readonly string[]) => void;
  /** Told when another tab has seen something. */
  readonly subscribe: (tell: () => void) => () => void;
}

export function seenAsks(you: string): SeenAsks {
  const kept = (): readonly string[] => {
    try {
      const { you: whose, ids } = JSON.parse(
        localStorage.getItem(KEY) ?? "{}",
      ) as { you?: unknown; ids?: unknown };
      return whose === you && Array.isArray(ids)
        ? ids.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  };
  let seen = new Set(kept());
  return {
    has: (id) => seen.has(id),
    add: (ids) => {
      if (ids.every((id) => seen.has(id))) return;
      seen = new Set([...kept(), ...seen, ...ids]);
      try {
        localStorage.setItem(
          KEY,
          JSON.stringify({ you, ids: [...seen].slice(-SEEN_KEPT) }),
        );
      } catch {
        // Seen in this tab, for as long as it is open.
      }
    },
    subscribe: (tell) => {
      const heard = ({ key }: StorageEvent): void => {
        if (key !== KEY) return;
        seen = new Set([...seen, ...kept()]);
        tell();
      };
      window.addEventListener("storage", heard);
      return () => window.removeEventListener("storage", heard);
    },
  };
}
