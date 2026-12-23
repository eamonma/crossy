// What a look is: the art round a waiting room and round the page where a puzzle is asked for.
//
// A look is a folder with one entry, `index.tsx`, whose `look` is one of these, and a line in the list
// (index.ts). The rooms themselves are not a look's to draw. The bar, the line that says what is really
// happening, the board, who is here and everything that can be pressed are WaitView's and AskPage's, the
// same in every look, and a look fills the places round them. It is told what is true, and handed nothing
// to act with. Every place is hidden from a screen reader, takes no press and is gone before the solving
// starts (Art.tsx), so a joke can never be the only word on anything.
//
// looks.test.tsx holds every look in the list to the rules at every stage of vectors/slop/wait.json.
import type { ComponentType } from "react";
import type { Act } from "../act";
import type { Pose } from "../poses";

/** The real steps, as people see them. They only go forward. */
export const STEPS = [
  "ahead",
  "finding",
  "placing",
  "writing",
  "checking",
  "ready",
  "over",
] as const;
export type Step = (typeof STEPS)[number];
/** What a deck has cards for: each step, and `quiet`, for a step with nothing new to say. */
export const SUITS = [...STEPS, "quiet"] as const;
export type Suit = (typeof SUITS)[number];
export type Deck<Card = string> = Readonly<Record<Suit, readonly Card[]>>;

/** A few seconds of the wait: one joke, one picture, one more thing on the pile. */
export interface Scene {
  readonly step: Step;
  readonly suit: Suit;
  /** How many of its suit came before it. */
  readonly n: number;
  /** How many of its step came before it. */
  readonly inStep: number;
  /** It was over before this screen came in, so it makes no entrance. */
  readonly before: boolean;
}

/** What is true of a waiting room, as far as a look may know. There is no title, no pattern and nobody's
 * name in it, and no reason why a puzzle is not being made. */
export interface RoomShown {
  /** Deals the decks. The same for everybody in the room. */
  readonly deal: number;
  readonly step: Step;
  /** Everything so far, the newest last. Never empty. */
  readonly scenes: readonly Scene[];
  /** The board is on the stage, and `Words` is not. */
  readonly board: boolean;
  readonly settled: boolean;
  /** What was typed, or null. Words kept private are never here, not even for whoever typed them, and
   * none are once it is over. */
  readonly words: string | null;
  readonly kept: boolean;
  readonly act: Pick<Act, "on" | "pose">;
  /** Less motion: whole and still. */
  readonly still: boolean;
  /** The puzzle is ready, and the art is on its way out. */
  readonly leaving: boolean;
}

/** What is true of the page where a puzzle is asked for. */
export interface AskShown {
  readonly deal: number;
  readonly pose: Pose;
  readonly still: boolean;
}

/** The mascot, dressed. */
export interface HimShown {
  readonly deal: number;
  readonly pose: Pose;
  readonly flip: boolean;
  readonly still: boolean;
}

export interface Look {
  readonly Him: ComponentType<HimShown>;
  readonly room: {
    /** Behind everything. */
    readonly Ground: ComponentType<RoomShown>;
    /** Round the board, and under it. */
    readonly Frame?: ComponentType<RoomShown>;
    /** On the stage until there is a board. */
    readonly Words: ComponentType<RoomShown>;
    /** Beside the board, over what the puzzle is. */
    readonly Window: ComponentType<RoomShown>;
    /** In the corner of what the puzzle is. */
    readonly Beside?: ComponentType<RoomShown>;
    /** Along the foot of the page, over nothing that can be pressed. */
    readonly Foot?: ComponentType<RoomShown>;
  };
  readonly ask: {
    readonly Ground: ComponentType<AskShown>;
    /** Pressing one puts its words in the field and asks for nothing. */
    readonly posters: readonly {
      readonly words: string;
      readonly Picture: ComponentType<AskShown>;
    }[];
    /** In place of Slop's name, which a screen reader still reads. */
    readonly Name?: ComponentType<AskShown>;
    readonly Foot?: ComponentType<AskShown>;
  };
  /** Every joke, so that all of them are held to the naming rules. */
  readonly decks: Readonly<Record<string, Deck>>;
  /** Jokes that belong to no step. */
  readonly lines?: Readonly<Record<string, readonly string[]>>;
  /** What has to have come before the look is shown. If any of it does not, the page stays as it is. */
  readonly needs: {
    /** As `document.fonts.load` takes them. */
    readonly fonts: readonly string[];
    readonly room: readonly string[];
    readonly ask: readonly string[];
  };
}

/** What a look is shown for. */
export type LookPage = "room" | "ask";
