// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
import type { Clue, Puzzle } from "../../domain/types";
import type { StoryParts } from "../../endgame/player";
import type { Face, Screening } from "../../party/follower/wordScreening";
import type { ScreenPlayer } from "../../party/follower/screen";
import type { Moment } from "./story";

export interface CastMember {
  readonly userId: string;
  /** The TV's name: the first word of a long one. */
  readonly name: string;
  readonly initial: string;
  /** On the night ground. */
  readonly color: string;
}

/** A word up on the TV, at one moment. */
export interface WordView {
  readonly parts: StoryParts;
  readonly screening: Screening;
  readonly clue: Clue;
  /** 6 Down. */
  readonly label: string;
  /** Shown by Sena. */
  readonly shownBy: string;
  readonly times: readonly string[];
  readonly counts: string;
  /** Null while the word goes back down. */
  readonly moment: Moment | null;
  tape(width: number): {
    ticks: { x: number; w: number }[];
    width: number;
    x(head: number): number;
  };
  colorOf(userId: string | null): string;
  nameOf(userId: string): string;
  /** The lift: how far up, what each square shows, how much ink. */
  readonly open: number;
  readonly faces: readonly Face[];
  readonly ink: number;
  readonly step: number;
  readonly settled: boolean;
  /** Everyone who typed in the word. */
  readonly people: ReadonlySet<string>;
  /** Whose go is playing. */
  readonly now: string | null;
}

/** The plain replay, no word up. */
export interface ReplayView {
  readonly clock: string;
  readonly subtitle: string | null;
  readonly mover: string | null;
  readonly paused: boolean;
  /** Who typed in the half minute of solve clock before the board's moment. */
  readonly lit: ReadonlySet<string>;
}

export interface StageProps {
  readonly puzzle: Puzzle;
  readonly title: string;
  readonly player: ScreenPlayer;
  readonly members: readonly CastMember[];
  colorOf(userId: string | null): string;
  readonly word: WordView | null;
  readonly replay: ReplayView;
  readonly reduced: boolean;
  /** One TV unit in px. */
  readonly unit: number;
}
