// The invitations for the signed-in app: one store, asked while an account with crews is looking. A
// screen says where the person is with `useStandAt`; every other screen is "elsewhere", where one toast
// stands until it is pressed.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import type { Invitations, Place } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { pageMoments } from "../net/moments";
import type { Answer } from "./api";
import { useCrewsDesk } from "./desk";
import { leavings } from "./leaving";
import { InvitationStore } from "./invitationStore";
import type { InvitationsView } from "./invitationStore";
import { crewName, sayWhyNot } from "./words";

export interface InvitationsDesk {
  readonly store: InvitationStore;
  readonly you: string;
  /** Join, and go where that leads. Resolves once it is settled either way. */
  readonly join: (id: string) => Promise<void>;
  /** Not now, with six seconds to change it. */
  readonly pass: (id: string) => void;
  /** Answer something home says once about a crew. */
  readonly answerNotice: (
    notice: Invitations["notices"][number],
    keepShowing: boolean,
  ) => void;
}

const Desk = createContext<InvitationsDesk | null>(null);
/** Null for an account without crews. */
export const useInvitationsDesk = (): InvitationsDesk | null =>
  useContext(Desk);

const UNDO_MS = 6000;

export function InvitationsProvider({
  epoch,
  board,
  onRoom,
  onCrew,
  onWait,
  children,
}: {
  /** Changes with the screen, when the invitations are asked for again. */
  epoch: string;
  /** This page is a board, which nothing may cover. */
  board: boolean;
  onRoom: (gameId: string) => void;
  onCrew: (crewId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  children: ReactNode;
}) {
  const crews = useCrewsDesk();
  const api = crews?.api ?? null;
  const you = crews?.you ?? null;
  const go = useRef({ onRoom, onCrew, onWait, reload: crews?.reload });
  go.current = { onRoom, onCrew, onWait, reload: crews?.reload };

  const desk = useMemo<InvitationsDesk | null>(() => {
    if (api === null || you === null) return null;
    const store = new InvitationStore({
      api,
      moments: pageMoments,
      now: Date.now,
      left: leavings.hidden,
      lessMotion: () =>
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    const refuse = (message: string): void =>
      toast({ id: "crew", tone: "error", message });
    const said = (answer: Answer<true>): void => {
      if (!answer.ok) refuse(sayWhyNot(answer));
    };
    return {
      store,
      you,
      join: async (id) => {
        const row = store.getSnapshot().rows.get(id);
        const crew = row?.crew;
        // Before joining a crew the server hears of the ones just left (leaving.ts).
        if (row?.kind === "crew") await leavings.sendNow();
        const answer = await store.join(id);
        if (!answer.ok)
          // Here it is about a room, not a crew's link.
          return refuse(
            answer.why === "DENIED"
              ? Copy.common.removedByHost
              : sayWhyNot(answer),
          );
        go.current.reload?.();
        if ("gameId" in answer.value)
          return go.current.onRoom(answer.value.gameId);
        if ("waitingRoomId" in answer.value) {
          const why = await go.current.onWait(answer.value.waitingRoomId);
          return why === null ? undefined : refuse(why);
        }
        if (crew !== undefined)
          toast({
            id: "crew",
            tone: "success",
            message: Copy.crews.said.joined({ crew: crewName(crew, you) }),
          });
        go.current.onCrew(answer.value.crewId);
      },
      pass: (id) => {
        toast({
          id: "crew",
          tone: "neutral",
          message: Copy.crews.said.passed,
          duration: UNDO_MS,
          action: {
            label: Copy.crews.said.undo,
            onPress: () => void store.undo(id).then(said),
          },
        });
        void store.pass(id).then(said);
      },
      answerNotice: (notice, keepShowing) =>
        void store.answerNotice(notice, keepShowing).then(said),
    };
  }, [api, you]);

  useEffect(() => desk?.store.start(), [desk]);
  const left = crews?.left;
  const was = useRef(left);
  useEffect(() => {
    if (left === was.current) return;
    was.current = left;
    desk?.store.settle();
    desk?.store.ask();
  }, [desk, left]);
  useEffect(() => desk?.store.on(board ? "board" : "elsewhere"), [desk, board]);
  const first = useRef(true);
  useEffect(() => {
    // Starting has asked already.
    if (first.current) first.current = false;
    else desk?.store.ask();
  }, [desk, epoch]);

  return <Desk.Provider value={desk}>{children}</Desk.Provider>;
}

const NOTHING: InvitationsView = {
  list: null,
  placement: null,
  rows: new Map(),
};
const never = (): (() => void) => () => {};

export function useInvitationsView(
  desk: InvitationsDesk | null,
): InvitationsView {
  return useSyncExternalStore(
    desk?.store.subscribe ?? never,
    desk?.store.getSnapshot ?? (() => NOTHING),
    () => NOTHING,
  );
}

/** Say where the person is while this screen is up. `place` is read each time it matters, so it may
 * look at the page; `when` is what makes it a different place, and null is nowhere to speak of. */
export function useStandAt(place: () => Place, when: string | null): void {
  const desk = useInvitationsDesk();
  const read = useRef(place);
  read.current = place;
  useEffect(
    () => (when === null ? undefined : desk?.store.stand(() => read.current())),
    [desk, when],
  );
}

/** How many are waiting, or 0. */
export function useWaitingCount(): number {
  return useInvitationsView(useInvitationsDesk()).placement?.count ?? 0;
}

/** A press that is answered once: the button is down until the answer. */
export function usePress(
  act: () => Promise<void>,
): readonly [busy: boolean, press: () => void] {
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const doing = useRef(act);
  doing.current = act;
  const press = useCallback(() => {
    setBusy(true);
    void doing.current().finally(() => live.current && setBusy(false));
  }, []);
  return [busy, press];
}
