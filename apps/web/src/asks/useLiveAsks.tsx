// Asking one person about a clue in a live room (design/solve/ASKING.md), one seam for LiveApp: the menu of
// a held clue, the marks the clue surfaces draw, the line when somebody asks, the faces after a call and
// the room's own mute. LiveApp places what this returns and moves its own cursor only when the reader goes
// or comes back.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import type { Direction } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { useCrewsDesk } from "../crews/desk";
import type { Clue, Puzzle } from "../domain/types";
import { firstEmpty, mayFlare } from "../flare/target";
import type { LiveFlare } from "../flare/useLiveFlare";
import type { Bearer } from "../net/authedFetch";
import type { GameStore } from "../store/gameStore";
import type { StackMember } from "../ui/primitives";
import { asksApi } from "./api";
import { askers } from "./AskFaces";
import { takesAskKey } from "./askKey";
import { AskLine } from "./AskLine";
import { ClueMenu } from "./ClueMenu";
import type { ClueAsks, ClueMark } from "./clueAsks";
import { askMarks, clueFilled, clueKey } from "./marks";
import type { ClueKey } from "./marks";
import { awayLately, whoToAsk } from "./people";
import { useAsking } from "./useAsking";
import { useAskLine } from "./useAskLine";
import { useCluePress } from "./useCluePress";
import type { HeldClue } from "./useCluePress";
import { useRoomAsks } from "./useRoomAsks";
import { askedLine, askedSpoken, askersNames } from "./words";

type Cursor = { readonly cell: number; readonly direction: Direction };

export interface LiveAsks {
  /** For the clue surfaces, or null once the game is over. */
  readonly clues: ClueAsks | null;
  readonly menu: ReactNode;
  /** The line over the reaction row, or null. */
  readonly line: ReactNode;
  readonly covered: boolean;
  /** The polite words for a live region. */
  readonly announce: string;
  /** The key on the board (A5): true when taken. */
  readonly keyDown: (e: {
    readonly key: string;
    readonly metaKey: boolean;
  }) => boolean;
  /** Draw the line after a call with the faces of those who are away. False when nobody is. */
  readonly called: (clue: Clue) => boolean;
  /** The reader's switch for the room (A21), or null while it is not known or there is nothing to mute. */
  readonly mute: { readonly on: boolean; readonly toggle: () => void } | null;
}

const seen = (tell: () => void): (() => void) => {
  document.addEventListener("visibilitychange", tell);
  return () => document.removeEventListener("visibilitychange", tell);
};
const isSeen = (): boolean => document.visibilityState !== "hidden";

export function useLiveAsks({
  store,
  puzzle,
  role,
  gameId,
  api: { apiBase, bearer },
  guest,
  members,
  selfId,
  filled,
  cursor,
  word,
  flare,
  boardShown,
  reduced,
  moveTo,
  focusBoard,
  band,
}: {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly role: "host" | "solver" | "spectator";
  readonly gameId: string;
  readonly api: { readonly apiBase: string; readonly bearer: Bearer };
  /** Somebody with no account, whom no phone is told for. */
  readonly guest: boolean;
  /** In the order they joined. */
  readonly members: readonly StackMember[];
  readonly selfId: string | null;
  /** The squares that hold a value on the reader's own board. */
  readonly filled: ReadonlySet<number>;
  readonly cursor: Cursor;
  /** The clue the cursor is on. */
  readonly word: Clue | undefined;
  readonly flare: LiveFlare;
  /** No sheet or list over the board. */
  readonly boardShown: boolean;
  readonly reduced: boolean;
  /** Move the reader's own cursor, as if they had put it there. */
  readonly moveTo: (cursor: Cursor) => void;
  readonly focusBoard: () => void;
  /** Where the current clue is drawn, for the key. */
  readonly band: () => HTMLElement | null;
}): LiveAsks {
  const ongoing = store.status === "ongoing";
  const api = useMemo(() => asksApi(apiBase, bearer), [apiBase, bearer]);
  const { ask, called } = useAsking(api, gameId);

  // ---- Being asked
  const visible = useSyncExternalStore(seen, isSeen, () => true);
  const line = useAskLine({
    clear: boardShown && visible && flare.line === null,
    reduced,
  });
  const [announce, setAnnounce] = useState("");
  const { asks, muted, mute } = useRoomAsks({
    store,
    puzzle,
    api,
    gameId,
    ongoing,
    onAsked: (clue, one) => {
      if (clueFilled(clue, filled)) return;
      line.hear(clue, one);
      setAnnounce(askedSpoken(askersNames([one]), clue));
    },
  });
  const waiting = useMemo(
    () => askMarks(asks, puzzle, filled),
    [asks, puzzle, filled],
  );
  const marks = useMemo(
    (): ReadonlyMap<ClueKey, ClueMark> =>
      new Map(
        [...waiting].map(([key, group]) => {
          const names = askersNames(group);
          return [
            key,
            {
              people: askers(group, members),
              tag: Copy.asking.tag({ names }),
              spoken: askedLine(names, group[0]!.clue),
            },
          ];
        }),
      ),
    [waiting, members],
  );

  // ---- Asking
  const may = mayFlare({ role, status: store.status, sync: store.sync });
  const desk = useCrewsDesk();
  const crews = desk?.crews.phase === "ready" ? desk.crews.data : null;
  const who = useMemo(
    () => whoToAsk({ members, selfId, crews: crews ?? [] }),
    [members, selfId, crews],
  );
  const anyone = who.here.length + who.room.length + who.crews.length > 0;
  const opens = useCallback(
    (clue: Clue): boolean => may && anyone && !clueFilled(clue, filled),
    [may, anyone, filled],
  );
  const [menu, setMenu] = useState<{ held: HeldClue; open: boolean } | null>(
    null,
  );
  const open = useCallback(
    (held: HeldClue) => setMenu({ held, open: true }),
    [],
  );
  const close = useCallback(
    () => setMenu((was) => (was === null ? null : { ...was, open: false })),
    [],
  );
  const { press, wasHeld } = useCluePress(open);
  // A4: the game ended, or the clue was filled in under the menu.
  const stale = menu !== null && menu.open && !opens(menu.held.clue);
  useEffect(() => {
    if (stale) close();
  }, [stale, close]);

  // When this page saw each person go, for who was here most recently (A8).
  const leftAt = useRef(new Map<string, number>());
  useEffect(
    () =>
      store.subscribePresence(({ kind, userId }) => {
        if (kind === "disconnected") leftAt.current.set(userId, Date.now());
      }),
    [store],
  );

  const clues = useMemo(
    (): ClueAsks | null =>
      ongoing ? { marks, opens, press, open, wasHeld } : null,
    [ongoing, marks, opens, press, open, wasHeld],
  );

  const { shown } = line;
  // Filled in before it was looked at, the clue needs nobody any more (A13).
  const over =
    shown !== null &&
    (!ongoing || (shown.went === null && clueFilled(shown.clue, filled)));
  const { dismiss } = line;
  useEffect(() => {
    if (over) dismiss();
  }, [over, dismiss]);
  const drawn =
    shown === null || over || !boardShown || flare.line !== null ? null : (
      <AskLine
        shown={shown}
        phase={shown.phase}
        reduced={reduced}
        people={askers(shown.asks, members)}
        names={askersNames(shown.asks)}
        onClue={word !== undefined && clueKey(word) === clueKey(shown.clue)}
        onGo={() => {
          line.go(cursor, word ?? null);
          moveTo({
            cell: firstEmpty(shown.clue, filled),
            direction: shown.clue.direction,
          });
          focusBoard();
        }}
        onBack={() => {
          if (shown.went !== null) moveTo(shown.went.from);
          dismiss();
          focusBoard();
        }}
        onDismiss={() => {
          dismiss();
          focusBoard();
        }}
        onFocusLost={focusBoard}
      />
    );

  return {
    clues,
    menu: (
      <ClueMenu
        held={menu?.held ?? null}
        open={menu?.open === true && !stale}
        onClose={close}
        who={who}
        crew={crews?.find((one) => one.people.length > 1)}
        current={(clue) =>
          word !== undefined && clueKey(word) === clueKey(clue)
        }
        self={members.find((m) => m.userId === selfId)}
        resting={flare.resting}
        onEveryone={(held) => flare.toClue(held.clue, filled)}
        onAsk={(person, held) => void ask(person, held.clue)}
        focusBoard={focusBoard}
      />
    ),
    line: drawn,
    covered: drawn !== null && shown?.phase === "on",
    announce,
    keyDown: (e) => {
      if (!takesAskKey(e)) return false;
      const element = band();
      if (word !== undefined && element !== null && opens(word))
        open({
          clue: word,
          on: element.dataset["press"] === "bar" ? "bar" : "band",
          by: "key",
          element,
        });
      return true;
    },
    called: (clue) => {
      const away = awayLately(members, selfId, leftAt.current);
      if (away.length === 0 || clueFilled(clue, filled)) return false;
      called(clue, away);
      return true;
    },
    mute:
      !ongoing || guest || muted === null
        ? null
        : {
            on: muted,
            toggle: () =>
              void mute(!muted).then((done) => {
                if (!done)
                  toast({
                    id: "mute",
                    tone: "error",
                    message: Copy.common.errors.unknown,
                  });
                else if (!muted)
                  toast({
                    id: "mute",
                    tone: "neutral",
                    message: Copy.asking.mute.muted,
                  });
              }),
          },
  };
}
