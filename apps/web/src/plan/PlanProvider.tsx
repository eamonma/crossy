// The signed-in account's own plan and what is left (PROTOCOL.md section 12f), read by Settings, the account
// menu, the card for a new plan and the page where a puzzle is asked for. Slop's puzzles are all that is
// counted, so an account without Slop asks for nothing and has no plan here.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { LimitName, LimitUsage, Usage } from "@crossy/protocol";
import { useFeature } from "@/hooks/useFeature";
import type { Identity } from "../identity";
import type { Bearer } from "../net/authedFetch";
import { pageMoments } from "../net/moments";
import { planApi } from "./api";
import type { PlanApi } from "./api";

export interface PlanDesk {
  /** Null until there is an answer. */
  readonly usage: Usage | null;
  /** There is no answer, and the last time it was asked for came to nothing. */
  readonly failed: boolean;
  /** Ask again, or join what is being asked. Resolves with the answer in place. */
  readonly refresh: () => Promise<void>;
  /** The card for a new plan is to be shown. */
  readonly card: boolean;
  /** Close the card, on every device. */
  readonly closeCard: () => void;
}

const Desk = createContext<PlanDesk | null>(null);
/** Null for an account with nothing that is counted, for a guest, and signed out. */
export const usePlan = (): PlanDesk | null => useContext(Desk);

/** One thing that is counted, or null while what is left is not known. */
export const useLimit = (name: LimitName): LimitUsage | null =>
  usePlan()?.usage?.limits.find((limit) => limit.name === name) ?? null;

/** Coming back to the page asks again, unless it was asked for this recently. */
const RECENT_MS = 60_000;

interface State {
  /** The account's own, so nothing of one is ever shown to another. */
  readonly of: PlanApi | null;
  readonly usage: Usage | null;
  readonly failed: boolean;
  /** Closed here. An answer that was on its way may still say that the card is there. */
  readonly closed: boolean;
}
const nothing = (of: PlanApi | null): State => ({
  of,
  usage: null,
  failed: false,
  closed: false,
});

export function PlanProvider({
  identity,
  apiBase,
  bearer,
  epoch,
  children,
}: {
  identity: Identity;
  apiBase: string;
  bearer: Bearer;
  /** Changes with the screen, when the plan is asked for again. */
  epoch: string;
  children: ReactNode;
}) {
  const counted = useFeature(identity, "slop");
  const you = counted ? (identity.getSession()?.userId ?? null) : null;
  const api = useMemo(
    () => (you === null ? null : planApi(apiBase, bearer)),
    [apiBase, bearer, you],
  );
  const [state, setState] = useState<State>(() => nothing(api));
  const { usage, failed, closed } = state.of === api ? state : nothing(api);

  const last = useRef<{
    api: PlanApi;
    at: number;
    going: Promise<void> | null;
  }>(null);
  const refresh = useCallback((): Promise<void> => {
    if (api === null) return Promise.resolve();
    if (last.current?.api === api && last.current.going !== null)
      return last.current.going;
    const asked = { api, at: Date.now(), going: null as Promise<void> | null };
    last.current = asked;
    asked.going = api.usage().then((answer) => {
      asked.going = null;
      // Another account has come since.
      if (last.current !== asked) return;
      setState((now) => {
        const mine = now.of === api ? now : nothing(api);
        return answer.ok
          ? {
              of: api,
              usage: answer.value,
              failed: false,
              closed: mine.closed && answer.value.card,
            }
          : { ...mine, failed: mine.usage === null };
      });
    });
    return asked.going;
  }, [api]);

  useEffect(() => void refresh(), [refresh, epoch]);
  useEffect(() => {
    if (api === null) return;
    return pageMoments((moment) => {
      const now = Date.now();
      const reset = usage?.limits.some(
        ({ resetsAt }) => resetsAt !== null && Date.parse(resetsAt) <= now,
      );
      if (
        reset === true ||
        (moment === "look" && now - (last.current?.at ?? 0) > RECENT_MS) ||
        (moment === "online" && usage === null)
      )
        void refresh();
    });
  }, [api, usage, refresh]);

  const closeCard = useCallback((): void => {
    if (api === null) return;
    setState((now) => ({ ...now, closed: true }));
    void api.closeCard();
  }, [api]);

  const card = usage?.card === true && !closed;
  const desk = useMemo<PlanDesk | null>(
    () => (api === null ? null : { usage, failed, refresh, card, closeCard }),
    [api, usage, failed, refresh, card, closeCard],
  );
  return <Desk.Provider value={desk}>{children}</Desk.Provider>;
}
