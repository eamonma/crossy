// What waits for the signed-in reader, from their crews and from whoever asked about a clue: one store,
// asked while somebody is looking, and seldom while a tab is hidden. A screen says where the person is with
// `useStandAt`; every other screen is "elsewhere", where one toast stands until it is pressed.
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
import type { AskedRoom, ClueRef, Invitations, Place } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { asksApi } from "../asks/api";
import type { WhyNot } from "../asks/api";
import { dismissals } from "../asks/dismissals";
import { latestOfEach } from "../asks/marks";
import { seenAsks } from "../asks/seen";
import { heldBearer } from "../net/heldBearer";
import { couldAsk, isQuiet } from "../asks/waiting";
import type { Bearer } from "../net/authedFetch";
import { hiddenMoments, oneTab, pageMoments } from "../net/moments";
import { sayWaiting } from "../ui/tabTitle";
import type { Answer } from "./api";
import { useCrewsDesk } from "./desk";
import { leavings } from "./leaving";
import { InvitationStore } from "./invitationStore";
import type { AsksOnScreen, InvitationsView } from "./invitationStore";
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
  /** Come into a room the reader was asked in, on its newest clue. Resolves once it is settled. */
  readonly openAsked: (room: AskedRoom) => Promise<void>;
  /** Stop, or start again, what is said about a room outside it. */
  readonly muteRoom: (room: AskedRoom, muted: boolean) => void;
  /** Be done with every clue the reader was asked about in a room, with a while to undo it. */
  readonly dismissRoom: (room: AskedRoom) => void;
}

/** The clue a room opens on, and whether it was filled in when it was asked about (ASKING.md A19). */
export type Headed = ClueRef & { readonly wasFilled: boolean };

const Desk = createContext<InvitationsDesk | null>(null);
/** Null outside the signed-in app. */
export const useInvitationsDesk = (): InvitationsDesk | null =>
  useContext(Desk);

const UNDO_MS = 6000;

/** Why a room somebody was asked in did not open (ASKING.md A19). */
const whyShut = ({ why }: WhyNot): string => {
  switch (why) {
    case "ASK_ENDED":
      return Copy.asking.ended;
    case "DENIED":
      return Copy.common.removedByHost;
    case "offline":
      return Copy.common.errors.network;
    default:
      return Copy.common.errors.unknown;
  }
};
const isHidden = (): boolean => document.visibilityState === "hidden";

export function InvitationsProvider({
  you,
  guest,
  apiBase,
  bearer,
  epoch,
  board,
  open,
  rooms,
  onRoom,
  onCrew,
  onWait,
  onAsked,
  children,
}: {
  /** The reader, or null when only the server knows. */
  you: string | null;
  /** Somebody without a full account, whose hidden tab asks nothing. */
  guest: boolean;
  apiBase: string;
  bearer: Bearer;
  /** Changes with the screen, when the invitations are asked for again. */
  epoch: string;
  /** This page is a board, which nothing may cover. */
  board: boolean;
  /** The room that is open. */
  open: string | null;
  /** The rooms the reader is in that are being solved, or null while that is not known. */
  rooms: readonly string[] | null;
  onRoom: (gameId: string) => void;
  onCrew: (crewId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  /** Into a room, on a clue somebody asked about. */
  onAsked: (gameId: string, clue: Headed) => void;
  children: ReactNode;
}) {
  const crews = useCrewsDesk();
  const theirs = crews?.api ?? null;
  const known = crews?.crews.phase === "ready" ? crews.crews.data : null;
  const go = useRef({ onRoom, onCrew, onWait, onAsked, reload: crews?.reload });
  go.current = { onRoom, onCrew, onWait, onAsked, reload: crews?.reload };
  const now = useRef({ theirs, crews, known, rooms, guest });
  now.current = { theirs, crews, known, rooms, guest };

  const desk = useMemo<InvitationsDesk>(() => {
    const me = you ?? "";
    const asks = asksApi(apiBase, bearer);
    const store = new InvitationStore({
      api: () => now.current.theirs,
      asks,
      seen: seenAsks(me),
      dismissals,
      // Until the crews are known, one of them may be muted.
      quiet: (room) =>
        now.current.crews?.crews.phase === "loading" ||
        isQuiet(room, now.current.known ?? []),
      moments: pageMoments,
      hidden: isHidden,
      hiddenMoments,
      tabs: oneTab("waiting", me),
      mayAskHidden: () => !now.current.guest,
      couldAsk: (muted) =>
        couldAsk({
          rooms: now.current.rooms,
          muted,
          crews: now.current.crews === null ? [] : now.current.known,
        }),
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
      you: me,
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
            message: Copy.crews.said.joined({ crew: crewName(crew, me) }),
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
      openAsked: async (room) => {
        const answer = await asks.join(room.gameId);
        const newest = room.asks[0];
        if (answer.ok && newest !== undefined) {
          const { number, direction } = newest.clue;
          store.putAsksAside([room]);
          return go.current.onAsked(room.gameId, {
            number,
            direction,
            wasFilled: newest.wasFilled,
          });
        }
        if (answer.ok) return;
        toast({ id: "ask", tone: "neutral", message: whyShut(answer) });
        store.askAsks();
      },
      dismissRoom: ({ gameId, asks: waiting }) => {
        const held = asksApi(apiBase, heldBearer(bearer));
        dismissals.dismiss({
          gameId,
          clues: latestOfEach(waiting),
          send: (one) => held.dismiss(gameId, one),
        });
      },
      muteRoom: (room, muted) =>
        void store.muteRoom(room.gameId, muted).then((answer) => {
          if (answer.ok && !muted) return;
          toast({
            id: "mute",
            tone: "neutral",
            message: answer.ok ? Copy.asking.mute.muted : whyShut(answer),
          });
        }),
    };
  }, [apiBase, bearer, you]);

  useEffect(() => desk.store.start(), [desk]);
  // Signing out, or reading as somebody else, leaves nothing to undo.
  useEffect(() => {
    if (you === null) return;
    dismissals.belongTo(you);
    return () => void dismissals.sendNow();
  }, [you]);
  // An account's crews are known a moment after the account is. Starting has asked for the rest.
  const asked = useRef<unknown>(undefined);
  useEffect(() => {
    if (asked.current !== undefined && asked.current !== theirs)
      desk.store.askInvitations();
    asked.current = theirs;
  }, [desk, theirs]);
  const crewsAre = crews?.crews;
  useEffect(() => desk.store.settle(), [desk, crewsAre]);
  // The tab's title, while nobody looks.
  useEffect(() => {
    const say = (): void =>
      sayWaiting(isHidden() && desk.store.getSnapshot().unseen);
    const turned = (): void => {
      desk.store.settle();
      say();
    };
    const stop = desk.store.subscribe(say);
    document.addEventListener("visibilitychange", turned);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", turned);
      sayWaiting(false);
    };
  }, [desk]);
  const left = crews?.left;
  const was = useRef(left);
  useEffect(() => {
    if (left === was.current) return;
    was.current = left;
    desk.store.settle();
    desk.store.ask();
  }, [desk, left]);
  useEffect(
    () => desk.store.on(board ? "board" : "elsewhere", open),
    [desk, board, open],
  );
  const first = useRef(true);
  useEffect(() => {
    // Starting has asked already.
    if (first.current) first.current = false;
    else desk.store.ask();
  }, [desk, epoch]);

  return <Desk.Provider value={desk}>{children}</Desk.Provider>;
}

const NOTHING: InvitationsView = {
  list: null,
  placement: null,
  rows: new Map(),
  asks: { rooms: null, read: 0, toast: null, count: 0 },
  unseen: false,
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

/** Say which asks this screen shows, which is seeing them. Null shows none. */
export function useAsksOnScreen(rooms: readonly AsksOnScreen[] | null): void {
  const store = useInvitationsDesk()?.store;
  useEffect(
    () => (rooms === null ? undefined : store?.onScreen(rooms)),
    [store, rooms],
  );
}

/** What waits at home. */
export interface Waiting {
  readonly count: number;
  /** How many of them are invitations. */
  readonly invitations: number;
  readonly title: string;
  readonly label: string;
}
export function useWaiting(): Waiting {
  const { placement, asks } = useInvitationsView(useInvitationsDesk());
  const invitations = placement?.count ?? 0;
  const count = invitations + asks.count;
  return asks.count === 0
    ? {
        count,
        invitations,
        title: Copy.crews.waiting.one,
        label: Copy.crews.waiting.count({ count }),
      }
    : {
        count,
        invitations,
        title: Copy.asking.home.waiting,
        label: Copy.asking.home.count({ count }),
      };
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
