// The card on home while a puzzle is being made, in the shape of a room's (ui/Home.tsx). It leads back to
// the waiting room, and when the puzzle is ready it steps aside for the room itself. Loaded only when
// this browser has been in a waiting room (HomeSlop.tsx).
import { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import { waitScreen } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import type { Bearer } from "../net/authedFetch";
import { Silhouette } from "../ui/Silhouette";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { slopApi } from "./api";
import type { LatelyRoom } from "./lately";
import { dealOf } from "./looks/pick";
import { stepOf } from "./looks/scenes";
import { Mascot } from "./Mascot";
import { isOver, sayLine, typeset } from "./say";
import { pageTitle } from "../ui/tabTitle";
import { sayMaking, sayNothing, sayReady } from "./tabTitle";
import { usePlayed, useWait } from "./useWait";
import type { SlopWait } from "@crossy/protocol";
import "./slop.css";

/** One headline of the news, which comes from the looks' kit and loads as a look does. */
const Headline = lazy(() => import("./looks/kit/news/Headline"));

/** Long enough to read and press. */
const READY_MS = 12_000;

export default function MakingCard({
  room,
  you,
  apiBase,
  bearer,
  onOpen,
  onReady,
  onDone,
  onPlay,
}: {
  room: LatelyRoom;
  you: string;
  apiBase: string;
  bearer: Bearer;
  onOpen: (token: string) => void;
  /** The puzzle is a game, which the list of rooms does not have yet. */
  onReady: () => void;
  /** Nothing is being made in this one: look at the next. */
  onDone: () => void;
  onPlay: (gameId: string) => void;
}) {
  const api = useMemo(() => slopApi(apiBase, bearer), [apiBase, bearer]);
  const [, state] = useWait(api, room.roomId, you);
  const wait = state.at === "in" ? state.wait : null;
  const line =
    wait === null
      ? null
      : waitScreen(wait.ask, wait.gameId, wait.host === you).line;
  const act = useRef({ onReady, onDone, onPlay });
  act.current = { onReady, onDone, onPlay };
  /** It was being made while this page was open, so how it ends is news. */
  const watched = useRef(false);

  const gone = state.at === "gone";
  const gameId = wait?.gameId ?? null;
  const title = wait?.ask.title ?? null;
  useEffect(() => {
    if (gone) act.current.onDone();
    if (gameId === null) return;
    if (watched.current) {
      sayReady();
      toast({
        id: "slop",
        tone: "success",
        duration: READY_MS,
        message:
          title === null
            ? Copy.slop.line.ready
            : Copy.slop.card.ready({ title }),
        action: {
          label: Copy.slop.card.play,
          onPress: () => act.current.onPlay(gameId),
        },
      });
      act.current.onReady();
    }
    act.current.onDone();
  }, [gone, gameId, title]);

  const over = line !== null && isOver(line);
  useEffect(() => {
    if (line === null || line === "ready") return;
    if (!over) watched.current = true;
    else if (!watched.current) act.current.onDone();
  }, [line, over]);

  const making = line !== null && line !== "ready" && !over;
  useEffect(() => {
    if (!making) return;
    sayMaking();
    // Ready has said its own by the time this is undone.
    return () => {
      if (pageTitle() === Copy.slop.tab.making) sayNothing();
    };
  }, [making]);

  if (wait === null || line === "ready" || (over && !watched.current))
    return null;
  return <Card wait={wait} you={you} onOpen={() => onOpen(room.token)} />;
}

function Card({
  wait,
  you,
  onOpen,
}: {
  wait: SlopWait;
  you: string;
  onOpen: () => void;
}) {
  const still = useReducedMotion();
  const played = usePlayed(wait, still);
  const { title } = wait.ask;
  const { line } = waitScreen(wait.ask, null, wait.host === you);
  return (
    <button
      type="button"
      className="slop-making ph-no-capture"
      data-testid="slop-making"
      aria-label={Copy.slop.card.label({
        title: title ?? Copy.slop.card.untitled,
      })}
      onClick={onOpen}
    >
      <span className="slop-wall slop-making-face">
        {played.mask !== null && !isOver(line) ? (
          <Silhouette mask={played.mask} className="mx-auto size-28" />
        ) : (
          <Mascot pose={isOver(line) ? "stuck" : "point"} still={still} />
        )}
      </span>
      <span className="slop-making-words">
        <b>{title === null ? Copy.slop.card.title : typeset(title)}</b>
        <span aria-live="polite">
          {sayLine(line, {
            wait,
            yours: wait.host === you,
            tryNumber: played.n,
          })}
        </span>
        <span className="slop-making-news" aria-hidden>
          <Suspense fallback={null}>
            <Headline step={stepOf(line)} deal={dealOf(wait.ask.askId)} />
          </Suspense>
        </span>
      </span>
    </button>
  );
}
