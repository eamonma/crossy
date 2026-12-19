// The titles reveal on a member's own page (scene.ts). On a finish seen live it plays after the last
// square, from the moment the page saw it: as a stage over the finished room when no TV is in the
// room, or, while a TV stages it, as a quiet phone that only buzzes in its owner's own beat and
// takes their colour at their name; until it is over the page's board shows no one's colour
// (ENDGAME.md ruling 50, scene.ts `plainBoard`). The first time a member opens a finished room it never saw
// reveal, it plays once, later and alone. A click or Escape steps out of a stage early, on this
// page only. When it is over the page's board keeps the earned squares glazed (GlazedRest.tsx).
//
// A room with no titles, an old room, or one already seen on this device plays nothing: the endgame
// is exactly as it was. Once it is over, the clue list's titles can play it again from the top
// (`again`), staged on this page.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Puzzle } from "../../domain/types";
import { linesOf, mineOf } from "./light";
import type { SaidTitle } from "./reader";
import { RevealStage } from "./RevealStage";
import { againScene, buzzOf, sceneFor } from "./scene";
import type { Scene } from "./scene";
import { positionAt } from "./sequence";
import { useReveal } from "./useReveal";
import "./reveal.css";

/** The haptic in the beat: two short taps. */
const BUZZ: readonly number[] = [28, 70, 28];

const seenKey = (gameId: string): string => `crossy.titles.seen.${gameId}`;

function readSeen(gameId: string | null): boolean {
  if (gameId === null) return false;
  try {
    return window.localStorage.getItem(seenKey(gameId)) !== null;
  } catch {
    return false;
  }
}

function markSeen(gameId: string | null): void {
  if (gameId === null) return;
  try {
    window.localStorage.setItem(seenKey(gameId), "1");
  } catch {
    // A page that cannot remember plays it again next time; nothing else depends on it.
  }
}

export interface TitlesRevealProps {
  /** The titles this build can say, in the order sent; empty for a room with none. */
  readonly titles: readonly SaidTitle[];
  /** Whether the titles have been asked for and answered (or not): until then nothing is decided. */
  readonly ready: boolean;
  /** This page saw the last square land, now. */
  readonly live: boolean;
  /** A TV is showing the room. */
  readonly tvInRoom: boolean;
  readonly gameId: string | null;
  readonly self: string | null;
  readonly solo: boolean;
  /** Everyone in the room, for the room's moment and the closing line. */
  readonly cast: readonly string[];
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  readonly writers: ReadonlyMap<number, string> | null;
  readonly nameOf: (userId: string) => string;
  readonly colorOf: (userId: string | null) => string;
  readonly reduced: boolean;
  /** The reveal is over on this page, or it plays none: the board may rest glazed. */
  readonly onDone: () => void;
  /** Where this page's reveal plays, once decided; null for none. */
  readonly onScene?: (scene: Scene | null) => void;
  /** Asked for again from the titles at rest: staged here from the top (scene.ts `againScene`). */
  readonly again?: boolean;
}

export function TitlesReveal(props: TitlesRevealProps) {
  const { titles, ready, gameId } = props;
  const [startMs] = useState(() => Date.now());
  const [seen] = useState(() => readSeen(gameId));
  // Decided once, the first time the titles are known, so a TV leaving the room or the roster
  // changing never turns a reveal into another halfway.
  const [scene, setScene] = useState<Scene | null | undefined>(undefined);
  const inputs = useRef(props);
  inputs.current = props;
  useEffect(() => {
    if (!ready || scene !== undefined) return;
    const p = inputs.current;
    const next =
      titles.length === 0
        ? null
        : p.again === true
          ? againScene(p.solo)
          : sceneFor({
              surface: "page",
              live: p.live,
              tvInRoom: p.tvInRoom,
              seen,
              solo: p.solo,
            });
    setScene(next);
    p.onScene?.(next);
  }, [ready, scene, titles, seen]);

  const run = useReveal({
    titles,
    scene: scene ?? null,
    startMs,
    solo: props.solo,
    cast: props.cast,
    nameOf: props.nameOf,
  });

  const finished = scene === null || run?.done === true;
  const done = useRef(props.onDone);
  done.current = props.onDone;
  useEffect(() => {
    if (!finished) return;
    if (scene !== null && scene !== undefined) markSeen(gameId);
    done.current();
  }, [finished, scene, gameId]);

  // A stage steps aside on Escape, on this page only.
  const skip = run?.skip;
  useEffect(() => {
    if (skip === undefined || finished || scene?.role !== "stage") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skip, finished, scene]);

  // The buzz: a private tap on this person's phone in their own title's beat.
  const pos = run === null ? null : positionAt(run.seq, run.t);
  const buzzing =
    scene?.buzz === true && pos !== null && buzzOf(pos, props.self);
  const buzzed = useRef(-1);
  useEffect(() => {
    if (!buzzing || pos === null || buzzed.current === pos.index) return;
    buzzed.current = pos.index;
    if (typeof navigator !== "undefined" && "vibrate" in navigator)
      navigator.vibrate([...BUZZ]);
  }, [buzzing, pos]);

  if (run === null || finished || scene === null || scene === undefined)
    return null;

  if (scene.role === "quiet") return <QuietReveal {...props} run={run} />;

  return (
    <RevealStage
      seq={run.seq}
      t={run.t}
      reduced={props.reduced}
      form="page"
      self={props.self}
      puzzle={props.puzzle}
      letters={props.letters}
      writers={props.writers}
      nameOf={props.nameOf}
      colorOf={props.colorOf}
      onSkip={run.skip}
    />
  );
}

/** A phone while the TV stages the reveal: the page stays the person's own, and at their name
 * their colour comes up over it, with their name and the title they earned. */
function QuietReveal({
  run,
  self,
  colorOf,
  nameOf,
  reduced,
}: TitlesRevealProps & {
  run: NonNullable<ReturnType<typeof useReveal>>;
}) {
  const clock = useMemo(
    () => ({
      seq: run.seq,
      pos: positionAt(run.seq, run.t),
      t: run.t,
      reduced,
    }),
    [run.seq, run.t, reduced],
  );
  const mine = mineOf(clock, self);
  const card = clock.pos.card;
  if (mine <= 0 || self === null || card === null) return null;
  const { name } = linesOf(clock);
  return (
    <div
      className="tr-quiet"
      style={{ "--who": colorOf(self) } as CSSProperties}
      aria-live="polite"
    >
      <div className="tr-mine" style={{ opacity: mine }} />
      <div
        className="tr-quiet-card"
        style={{
          opacity: name,
          transform: reduced ? undefined : `scale(${0.94 + 0.06 * name})`,
        }}
      >
        <span className="tr-quiet-name">{nameOf(self)}</span>
        <span className="tr-quiet-title">{card.title}</span>
      </div>
    </div>
  );
}
