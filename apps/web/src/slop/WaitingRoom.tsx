// The waiting room for someone who is in it (PROTOCOL.md section 12e). It asks for what is true, plays
// it, and once there is a game hands the room over as it stands. Nobody presses anything for that. A room
// with a look on lets the art take a bow and go first, so what is handed over is the plain room.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AskSlopRequest, SlopWait } from "@crossy/protocol";
import { waitScreen } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { Identity } from "../identity";
import { PageFrame } from "../ui/PagePanel";
import { SpectateBanner } from "../ui/SpectateBanner";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { actOf } from "./act";
import { tokenOf } from "./api";
import type { SlopApi, WhyNot } from "./api";
import type { Arrival } from "./arrival";
import { AskForm } from "./AskForm";
import { requestOf } from "./asking";
import type { Asking } from "./asking";
import { forget, remember } from "./lately";
import { stepOf, useScenes } from "./looks/scenes";
import { useLook } from "./looks/useLook";
import type { Dressed } from "./looks/useLook";
import { hasNext, heard, step as nextPattern } from "./patterns";
import { crewOf, isOver, sayLine, sayWhyNot } from "./say";
import { Table } from "./snake/table";
import { sayMaking, sayNothing, sayReady } from "./tabTitle";
import { usePuzzlesLeft } from "./usePuzzlesLeft";
import { useLong, usePlayed, useSince, useWait } from "./useWait";
import type { WaitStore } from "./waitStore";
import { WaitView } from "./WaitView";

export function WaitingRoom({
  api,
  roomId,
  you,
  guest,
  identity,
  turnstileSiteKey,
  asked,
  onGame,
  onGone,
  onLeave,
}: {
  api: SlopApi;
  roomId: string;
  you: string;
  /** Waits and watches, and cannot solve. */
  guest: boolean;
  identity: Identity;
  /** The captcha's key, for a guest who signs in with an email code. */
  turnstileSiteKey?: string | undefined;
  /** A look by name, for whoever has Slop (`?look=`). */
  asked: string | null;
  /** The puzzle is a game. */
  onGame: (arrival: Arrival) => void;
  /** Not in it any more, or it is no more. */
  onGone: () => void;
  onLeave: () => void;
}) {
  const [store, state] = useWait(api, roomId, you);
  const gone = state.at === "gone";
  const dressed = useLook(
    state.at === "in" ? state.wait.ask.askId : null,
    asked,
  );
  const go = useRef(onGone);
  go.current = onGone;
  useEffect(() => {
    if (!gone) return;
    forget(you, roomId);
    go.current();
  }, [gone, roomId, you]);

  if (state.at === "failed")
    return (
      <PageFrame>
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="m-0 font-display text-title font-medium text-text">
            {Copy.slop.wait.failed}
          </h1>
          <p className="m-0 text-body text-text-muted">
            {sayWhyNot(state.why)}
          </p>
          <Button size="lg" onClick={() => void store.look()}>
            {Copy.slop.wait.retry}
          </Button>
        </div>
      </PageFrame>
    );
  if (state.at !== "in" || dressed.soon)
    return (
      <div
        role="status"
        aria-busy
        aria-label={Copy.slop.wait.loading}
        className="h-full"
      >
        <PageFrame />
      </div>
    );
  return (
    <Waiting
      api={api}
      store={store}
      wait={state.wait}
      offline={state.offline}
      you={you}
      guest={guest}
      identity={identity}
      turnstileSiteKey={turnstileSiteKey}
      dressed={dressed}
      onGame={onGame}
      onLeave={onLeave}
    />
  );
}

const focusBoard = (): void =>
  document
    .querySelector<HTMLElement>("[data-testid=slop-pattern]")
    ?.focus({ preventScroll: true });

/** The puzzle is ready: the snake stands where it stopped, and the art takes its bow; then it goes. */
const BOW_MS = 1_000;
const GO_MS = 750;

function Waiting({
  api,
  store,
  wait,
  offline,
  you,
  guest,
  identity,
  turnstileSiteKey,
  dressed,
  onGame,
  onLeave,
}: {
  api: SlopApi;
  store: WaitStore;
  wait: SlopWait;
  offline: boolean;
  you: string;
  guest: boolean;
  identity: Identity;
  turnstileSiteKey?: string | undefined;
  dressed: Dressed;
  onGame: (arrival: Arrival) => void;
  onLeave: () => void;
}) {
  const still = useReducedMotion();
  const { ask, gameId } = wait;
  const yours = wait.host === you;
  const screen = waitScreen(ask, gameId, yours);
  const played = usePlayed(wait, still);
  const settled = screen.stage === "pattern" && played.settled;
  const { cheering, bout } = useSince(settled);
  const long = useLong(wait);
  const over = isOver(screen.line);
  // Until the pattern stands on the screen the last ones tried are still being shown.
  const step = stepOf(
    screen.stage === "pattern" && !settled ? "placing" : screen.line,
  );
  const scenes = useScenes(ask.askId, step, still);
  const { look, broke } = dressed;

  // A game of Snake while the clues are written, one for each pattern. With less motion a square is picked.
  const table = useMemo(
    () =>
      settled && !still && ask.mask !== null
        ? new Table(ask.mask, Math.random)
        : null,
    // A mask is settled once for an ask, whichever answer it is read from.
    [ask.askId, settled, still],
  );
  const [plays, setPlays] = useState(true);

  // Pressing
  const [asking, setAsking] = useState<Asking | null>(null);
  const left = usePuzzlesLeft(api, asking !== null);
  const [refused, setRefused] = useState<WhyNot | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const press = async (act: () => Promise<{ ok: boolean } & object>) => {
    setBusy(true);
    setNotice(null);
    const answer = (await act()) as { ok: true } | ({ ok: false } & WhyNot);
    setBusy(false);
    if (!answer.ok) setNotice(sayWhyNot(answer));
  };
  const last: Asking = {
    words: ask.words ?? "",
    size: ask.size,
    level: ask.level,
    show: !ask.wordsPrivate,
    crewId: null,
  };

  const [signingIn, setSigningIn] = useState(false);
  const signIn = (provider: "discord" | "apple"): void => {
    setSigningIn(true);
    void identity.signInWithProvider(provider).catch(() => setSigningIn(false));
  };
  // The line the game has over its board for a guest, already where it will be.
  const banner = guest && (
    <SpectateBanner
      guest
      onUpgrade={() => {}}
      onSignIn={() => signIn("discord")}
      onAppleSignIn={() => signIn("apple")}
      upgrading={false}
      signingIn={signingIn}
      anotherWay={{ identity, turnstileSiteKey }}
    />
  );

  // Coming back leads here, whichever way this browser came in.
  const { waitingRoomId, link } = wait;
  useEffect(() => {
    const token = tokenOf(link);
    if (token !== null)
      remember(you, { roomId: waitingRoomId, token, mine: yours });
  }, [you, waitingRoomId, link, yours]);

  // The turn into a game
  const landed = useRef(false);
  const [going, setGoing] = useState(false);
  useEffect(() => {
    sayMaking();
    return () => {
      if (!landed.current) sayNothing();
    };
  }, []);
  const hand = useRef(onGame);
  hand.current = onGame;
  useEffect(() => {
    if (gameId === null || landed.current) return;
    sayReady();
    let last = heard(played, ask);
    while (hasNext(last)) last = nextPattern(last);
    // Where the snake's head stops is where this person starts, if they played.
    const head = plays ? (table?.freeze() ?? null) : null;
    const give = (): void => {
      landed.current = true;
      const tall =
        document.querySelector<HTMLElement>(".slop-slab")?.offsetHeight ?? 0;
      forget(you, waitingRoomId);
      hand.current({
        gameId,
        start:
          head ??
          wait.people.find(({ userId }) => userId === you)?.start ??
          null,
        plain: look !== null,
        still: last.settled ? (
          <>
            {!bows && (
              <p role="alert" className="sr-only">
                {Copy.slop.line.ready}
              </p>
            )}
            <WaitView
              wait={wait}
              you={you}
              played={last}
              act={{ on: "panel", pose: "bow" }}
              still={still}
              banner={banner}
              keys={!guest}
              actions={null}
              dress={look && { look, art: "gone", tall }}
            />
          </>
        ) : null,
      });
    };
    // Nobody is kept waiting for what they cannot see.
    const bows =
      (look !== null || head !== null) &&
      settled &&
      document.visibilityState === "visible";
    if (!bows) return give();
    const timers = [
      setTimeout(() => setGoing(true), BOW_MS),
      setTimeout(give, BOW_MS + (look === null ? 0 : GO_MS)),
    ];
    return () => timers.forEach(clearTimeout);
    // Once, with what was true when the game came.
  }, [gameId]);

  // The board takes the keys as soon as there is one to pick a square on, unless someone is typing.
  const canPick = settled && gameId === null;
  useEffect(() => {
    if (canPick && document.activeElement === document.body) focusBoard();
  }, [canPick]);

  return (
    <>
      <Said
        title={ask.title}
        settled={settled}
        snake={table !== null && plays}
        over={
          over ? sayLine(screen.line, { wait, yours, tryNumber: null }) : null
        }
        ready={gameId !== null}
      />
      <WaitView
        wait={wait}
        you={you}
        played={played}
        act={actOf({
          screen,
          titled: ask.title !== null,
          tryNumber: played.n,
          settled,
          cheering,
          bout,
          long,
          still,
        })}
        offline={offline}
        long={long && !over}
        still={still}
        banner={banner}
        keys={!guest}
        notice={notice}
        form={
          asking === null ? undefined : (
            <AskForm
              asking={asking}
              onChange={setAsking}
              refused={refused}
              left={left}
              crew={crewOf(wait, you)}
              autoFocus
              note={over ? undefined : Copy.slop.wait.changeNote}
              cancel={{
                label: over ? Copy.slop.wait.cancel : Copy.slop.wait.keepPuzzle,
                run: () => setAsking(null),
              }}
              onAsk={async (request: AskSlopRequest) => {
                setRefused(null);
                const answer = await store.askAgain(request);
                if (answer.ok) setAsking(null);
                else if (answer.why === "SLOP_DAY_FULL")
                  await left.found(answer.body.nextAt);
                else setRefused(answer);
              }}
            />
          )
        }
        dress={look && { look, scenes, broke, art: going ? "leaving" : "up" }}
        play={
          table && {
            table,
            on: plays,
            toggle: (on) => {
              setPlays(on);
              focusBoard();
            },
            leaving: going,
          }
        }
        actions={
          gameId !== null
            ? null
            : {
                busy,
                pick: (cell) => store.pick(cell),
                leave: onLeave,
                change: () => {
                  setRefused(null);
                  setNotice(null);
                  setAsking(last);
                },
                stop: () => void press(() => store.stop()),
                sameWords: () =>
                  void press(() => store.askAgain(requestOf(last))),
                keepWords: (on) => void press(() => store.keepWords(on)),
              }
        }
      />
    </>
  );
}

/** Each change of stage, read aloud once. Patterns being tried are not (design/slop/ARCHITECTURE.md
 * section 8). */
function Said({
  title,
  settled,
  snake,
  over,
  ready,
}: {
  title: string | null;
  settled: boolean;
  /** The snake has the arrow keys. */
  snake: boolean;
  over: string | null;
  ready: boolean;
}) {
  return (
    <div className="sr-only ph-no-capture" aria-live="polite">
      {ready && <p>{Copy.slop.line.ready}</p>}
      {title !== null && <p>{Copy.slop.say.title({ title })}</p>}
      {settled && <p>{snake ? Copy.slop.say.snake : Copy.slop.say.pattern}</p>}
      {over !== null && <p>{over}</p>}
    </div>
  );
}
