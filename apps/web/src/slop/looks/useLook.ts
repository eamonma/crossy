// The look of a page, once it has come. Until then, and if it never does, there is none and the page is
// Slop's own.
import { useCallback, useEffect, useState } from "react";
import { loadLook, lookFor } from "./index";
import type { Look, LookPage } from "./look";

/** A page that has just been opened waits this long for its look, so that a quick one makes no change of
 * scene. After that it opens as it is. */
const GRACE_MS = 400;

export interface Dressed {
  readonly look: Look | null;
  /** The page may still open with its look on. */
  readonly soon: boolean;
  /** Something in the look threw. The page goes on without it. */
  readonly broke: () => void;
}

/** `id`: the ask's, or the visit's, and null while neither is known. `asked`: a look by name. */
export function useLook(
  id: string | null,
  page: LookPage,
  asked: string | null,
): Dressed {
  const name = id === null ? null : lookFor(id, asked);
  const [got, setGot] = useState<{
    readonly name: string;
    readonly look: Look | null;
  } | null>(null);
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    if (name === null) return;
    let live = true;
    const put = (look: Look | null): void => {
      if (live) setGot({ name, look });
    };
    loadLook(name, page).then(put, () => put(null));
    return () => {
      live = false;
    };
  }, [name, page]);
  const known = id !== null;
  useEffect(() => {
    if (!known) return;
    const timer = setTimeout(() => setPatient(false), GRACE_MS);
    return () => clearTimeout(timer);
  }, [known]);
  const broke = useCallback(
    () => setGot((was) => was && { ...was, look: null }),
    [],
  );
  return {
    // Between two asks the look of the first stays up until the second's is here.
    look: name === null ? null : (got?.look ?? null),
    soon: name !== null && got === null && patient,
    broke,
  };
}
