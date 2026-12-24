// What the server says of asking before anyone does (PROTOCOL.md section 12e, "How many puzzles"). It is a
// hint: with no answer nothing is said, and the ask itself decides.
import { useEffect, useState } from "react";
import type { SlopAsking } from "@crossy/protocol";
import type { SlopApi } from "./api";

/** Asked for when a form opens. Null until there is an answer, and while none is open. */
export function useAsking(
  api: Pick<SlopApi, "asking">,
  open = true,
  /** Asked again when it changes. */
  epoch = 0,
): SlopAsking | null {
  const [asking, setAsking] = useState<SlopAsking | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void api.asking().then((answer) => {
      if (live) setAsking(answer.ok ? answer.value : null);
    });
    return () => {
      live = false;
      setAsking(null);
    };
  }, [api, open, epoch]);
  return asking;
}
