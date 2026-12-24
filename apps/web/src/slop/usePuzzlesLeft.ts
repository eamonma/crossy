// How many more puzzles this person can ask for, as the form where they ask says it: at the foot while one or
// two are left, over the field with none, and again once the count has reset under an open page. The plan's
// count is the plan's (plan/PlanProvider.tsx). `GET /slop/asking` knows of the ten asks as well (PROTOCOL.md
// section 12e), which can end first. The ask itself decides.
import { useEffect, useRef, useState } from "react";
import type { LimitUsage } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { useLimit, usePlan } from "../plan/PlanProvider";
import { sayReset, sentences, was } from "../plan/say";
import type { SlopApi } from "./api";
import { sayUntil } from "./say";
import { useAsking } from "./useAsking";

const A = Copy.slop.ask;

export interface PuzzlesLeft {
  /** Over the field: they cannot ask now, and when they can. Null when they can. */
  readonly full: string | null;
  /** At the foot of the form, or null. */
  readonly line: string | null;
  /** An ask was refused for it. Resolves once `full` can say so. */
  readonly found: (nextAt: string | undefined) => Promise<void>;
}

/** So few are said to be left before anyone runs out. */
const FEW = 2;
/** How often a time that has passed is looked for. */
const LOOK_MS = 30_000;

function lastAsked({ lastUsedAt }: LimitUsage): string {
  if (lastUsedAt === null) return A.none;
  const { day, time, date } = was(lastUsedAt);
  return day === "today" ? A.lastAt({ time }) : A.lastOn({ date });
}

/** `open`: a form is on the screen. */
export function usePuzzlesLeft(
  api: Pick<SlopApi, "asking">,
  open = true,
): PuzzlesLeft {
  const refresh = usePlan()?.refresh;
  const limit = useLimit("slopPuzzles");
  /** The count went up while the form was open: how often, so far. */
  const [resets, setResets] = useState(0);
  const standing = useAsking(api, open, resets);
  /** Until when, as the last ask was told. */
  const [told, setTold] = useState<string | null>(null);

  // What was made or came to nothing since the page opened changes how many are left.
  useEffect(() => {
    if (open) void refresh?.();
  }, [open, refresh]);

  const left = limit?.left ?? null;
  const before = useRef(left);
  useEffect(() => {
    if (left !== null && before.current !== null && left > before.current) {
      setResets((n) => n + 1);
      setTold(null);
    }
    before.current = left;
  }, [left]);

  const nextAt = told ?? standing?.nextAt ?? null;
  const waits = nextAt !== null && Date.parse(nextAt) > Date.now();
  const [, look] = useState(0);
  useEffect(() => {
    if (!waits) return;
    const timer = setInterval(() => look((n) => n + 1), LOOK_MS);
    return () => clearInterval(timer);
  }, [waits]);

  const reset = sayReset(limit?.resetsAt ?? null);
  return {
    full:
      limit?.left === 0
        ? sentences(told === null ? A.none : lastAsked(limit), reset)
        : waits
          ? sayUntil(nextAt)
          : null,
    line:
      left !== null && left > 0 && !waits && (left <= FEW || resets > 0)
        ? sentences(A.left({ count: left }), reset)
        : null,
    found: async (until) => {
      await refresh?.();
      setTold(until ?? null);
    },
  };
}
