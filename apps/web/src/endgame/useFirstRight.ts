// Who was first right in each square of a finished game, for what has no play log to read them from: the bloom,
// which may start before the log has come, and the page of somebody the log is not for. Null until the answer
// lands, for good where it never does, and where there is no `source` to ask.
import { useEffect, useState } from "react";
import { fetchOwners } from "./owners";
import type { Owners } from "./owners";
import type { EndgameSource } from "./useEndgameData";

export function useFirstRight(source: EndgameSource | null): Owners | null {
  const [owners, setOwners] = useState<Owners | null>(null);
  useEffect(() => {
    setOwners(null);
    if (source === null) return;
    const signal = { aborted: false };
    void fetchOwners(source, { signal }).then((answer) => {
      if (!signal.aborted) setOwners(answer);
    });
    return () => {
      signal.aborted = true;
    };
  }, [source]);
  return owners;
}
