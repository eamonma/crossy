// The waiting room for someone who is in it (PROTOCOL.md section 12e). It asks for what is true, plays
// it, and once there is a game hands the room over as it stands. Nobody presses anything for that.
import { useEffect, useRef, useState } from "react";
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
import type { Asking } from "./AskForm";
import { forget, remember } from "./lately";
import { heard, step, hasNext } from "./patterns";
import { isOver, sayLine, sayWhyNot } from "./say";
import { sayMaking, sayNothing, sayReady } from "./tabTitle";
import { useLong, usePlayed, useSince, useWait } from "./useWait";
import type { WaitStore } from "./waitStore";
import { WaitView } from "./WaitView";

export function WaitingRoom({
  api,
  roomId,
  you,
  guest,
  identity,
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
  /** The puzzle is a game. */
  onGame: (arrival: Arrival) => void;
  /** Not in it any more, or it is no more. */
  onGone: () => void;
  onLeave: () => void;
}) {
  const [store, state] = useWait(api, roomId, you);
  const gone = state.at === "gone";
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
  if (state.at !== "in")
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
      store={store}
      wait={state.wait}
      offline={state.offline}
      you={you}
      guest={guest}
      identity={identity}
      onGame={onGame}
      onLeave={onLeave}
    />
  );
}

function Waiting({
  store,
  wait,
  offline,
  you,
  guest,
  identity,
  onGame,
  onLeave,
}: {
  store: WaitStore;
  wait: SlopWait;
  offline: boolean;
  you: string;
  guest: boolean;
  identity: Identity;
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

  // Pressing
  const [asking, setAsking] = useState<Asking | null>(null);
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
    keep: ask.wordsPrivate,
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
    landed.current = true;
    forget(you, waitingRoomId);
    sayReady();
    let last = heard(played, ask);
    while (hasNext(last)) last = step(last);
    hand.current({
      gameId,
      start: wait.people.find(({ userId }) => userId === you)?.start ?? null,
      still: last.settled ? (
        <>
          <p role="alert" className="sr-only">
            {Copy.slop.line.ready}
          </p>
          <WaitView
            wait={wait}
            you={you}
            played={last}
            act={{ on: "panel", pose: "bow" }}
            still={still}
            banner={banner}
            keys={!guest}
            actions={null}
          />
        </>
      ) : null,
    });
    // Once, with what was true when the game came.
  }, [gameId]);

  // The board takes the keys as soon as there is one to pick a square on, unless someone is typing.
  const canPick = settled && gameId === null;
  useEffect(() => {
    if (canPick && document.activeElement === document.body)
      document
        .querySelector<HTMLElement>("[data-testid=slop-pattern]")
        ?.focus({ preventScroll: true });
  }, [canPick]);

  return (
    <>
      <Said
        title={ask.title}
        settled={settled}
        over={
          over ? sayLine(screen.line, { wait, yours, tryNumber: null }) : null
        }
      />
      <WaitView
        wait={wait}
        you={you}
        played={played}
        act={actOf({
          screen,
          titled: ask.title !== null,
          size: ask.size,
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
                else setRefused(answer);
              }}
            />
          )
        }
        actions={{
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
            void press(() =>
              store.askAgain({
                words: last.words,
                size: last.size,
                level: last.level,
                ...(last.keep && { wordsPrivate: true as const }),
              }),
            ),
          keepWords: (on) => void press(() => store.keepWords(on)),
        }}
      />
    </>
  );
}

/** Each change of stage, read aloud once. Patterns being tried are not (design/slop/ARCHITECTURE.md
 * section 8). */
function Said({
  title,
  settled,
  over,
}: {
  title: string | null;
  settled: boolean;
  over: string | null;
}) {
  return (
    <div className="sr-only ph-no-capture" aria-live="polite">
      {title !== null && <p>{Copy.slop.say.title({ title })}</p>}
      {settled && <p>{Copy.slop.say.pattern}</p>}
      {over !== null && <p>{over}</p>}
    </div>
  );
}
