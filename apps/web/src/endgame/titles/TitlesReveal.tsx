// The titles reveal on a member's own page (scene.ts). On a finish seen live it plays after the last
// square, from the moment the page saw it: as a stage over the finished room when no TV is in the
// room, or, while a TV stages it, as a quiet phone that only buzzes in its owner's own beat and
// takes their colour at their name; until it is over the page's board shows no one's colour
// (ENDGAME.md ruling 50, scene.ts `plainBoard`). At the finish it is a ceremony (owner ruling
// 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21): no tap or Escape steps out of it, and it holds the
// page (pageHold.ts) until it is over. When it is over the page's board keeps the earned squares
// glazed (GlazedRest.tsx).
//
// A room with no titles, an old room, or a room opened already finished plays nothing by itself:
// the endgame is exactly as it was. The clue list's titles can play it again from the top
// (`again`), staged on this page, and a click or Escape steps out of that.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Puzzle } from "../../domain/types";
import { coverAt, linesOf, mineOf } from "./light";
import { useHoldPage } from "./pageHold";
import type { SaidTitle } from "./reader";
import { RevealStage, spoken } from "./RevealStage";
import { againScene, buzzOf, holdsPage, sceneFor } from "./scene";
import type { Scene } from "./scene";
import { positionAt } from "./sequence";
import { useReveal } from "./useReveal";
import "./reveal.css";

/** The haptic in the beat: two short taps. */
const BUZZ: readonly number[] = [28, 70, 28];

const CONTENTS: CSSProperties = { display: "contents" };

export interface TitlesRevealProps {
  /** The titles this build can say, in the order sent; empty for a room with none. */
  readonly titles: readonly SaidTitle[];
  /** Whether the titles have been asked for and answered (or not): until then nothing is decided. */
  readonly ready: boolean;
  /** This page saw the last square land, now. */
  readonly live: boolean;
  /** A TV is showing the room. */
  readonly tvInRoom: boolean;
  /** The wall clock (ms) the finish landed at, when this page caught up with it rather than saw it
   * land (a reconnect): the ceremony runs from there, and never starts once it is over. Absent,
   * it runs from this mount, the finish as this page saw it. */
  readonly finishAt?: number | null | undefined;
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
  /** Asked for from the Marquee: that one title's moment alone, its index into `titles`. */
  readonly only?: number | null | undefined;
  /** The stage's curtain is all the way up: over this room, whose clay may go under it, or on the TV,
   * which is what everybody here is then looking at. */
  readonly onCover?: () => void;
}

export function TitlesReveal(props: TitlesRevealProps) {
  const { titles, ready } = props;
  const [mountedAt] = useState(() => Date.now());
  const startMs =
    props.again === true ? mountedAt : (props.finishAt ?? mountedAt);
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
          ? againScene()
          : sceneFor({
              surface: "page",
              live: p.live,
              tvInRoom: p.tvInRoom,
              solo: p.solo,
            });
    setScene(next);
    p.onScene?.(next);
  }, [ready, scene, titles]);

  const only = props.only ?? null;
  const shown = useMemo(
    () => (only === null ? titles : titles.slice(only, only + 1)),
    [titles, only],
  );
  const run = useReveal({
    titles: shown,
    alone: only !== null,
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
    if (finished) done.current();
  }, [finished]);

  // Once the stage covers the room, the finish's clay under it has done its work.
  const covered = run !== null && run.t >= coverAt(run.seq);
  const cover = useRef(props.onCover);
  cover.current = props.onCover;
  useEffect(() => {
    if (covered || finished) cover.current?.();
  }, [covered, finished]);

  // The finish's ceremony holds the page while it plays.
  const hold = useRef<HTMLDivElement>(null);
  useHoldPage(hold, run !== null && holdsPage(scene, finished));

  // Play again steps aside on Escape, on this page only. The ceremony never does.
  const skip = scene?.skippable === true ? run?.skip : undefined;
  useEffect(() => {
    if (skip === undefined || finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skip, finished]);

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

  return (
    <div ref={hold} style={CONTENTS}>
      {scene.role === "quiet" ? (
        <QuietReveal {...props} run={run} />
      ) : (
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
          titles={titles}
          only={only}
          onSkip={skip}
        />
      )}
    </div>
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
  // A screen reader hears each title as it lands, here as on the TV.
  const said = (
    <p className="sr-only" aria-live="polite">
      {spoken(card, clock.pos.step, run.seq.cast, nameOf)}
    </p>
  );
  if (mine <= 0 || self === null || card === null) return said;
  const { name } = linesOf(clock);
  return (
    <div
      className="tr-quiet"
      style={{ "--who": colorOf(self) } as CSSProperties}
    >
      {said}
      <div className="tr-mine" style={{ opacity: mine }} />
      <div
        className="tr-quiet-card"
        aria-hidden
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
