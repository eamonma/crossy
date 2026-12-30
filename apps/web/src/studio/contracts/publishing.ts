// Publishing a puzzle and starting rooms on it (ARCHITECTURE.md, section 5). Like the account
// itself, everything here is in the Studio's words: no route, status code or header.
import type { Hurdle, NoAnswer } from "./account";
import type { StudioDocument } from "@crossy/protocol/studio";
import type { Problem } from "@crossy/studio";

/** One published copy. It never changes but to be withdrawn. */
export interface PublishedEdition {
  /** 1, 2, 3 in one puzzle. The highest is the one new rooms play, unless it is withdrawn. */
  readonly number: number;
  /** What a room is started on. Two editions with the same content share one. */
  readonly puzzleId: string;
  /** The account's revision that was published. */
  readonly revision: number;
  readonly publishedAt: number;
  readonly withdrawnAt: number | null;
}
export interface Room {
  readonly gameId: string;
  /** Lets another person in, on the end of the room's link. */
  readonly code: string;
}

/** The puzzle is in the trash, or the account no longer has it. */
export type NotThere = { readonly status: "deleted" | "gone" };

export type PublishAnswer =
  | {
      readonly status: "published";
      readonly edition: PublishedEdition;
      /** The latest edition was this puzzle already, so none was added. */
      readonly unchanged: boolean;
    }
  /** The account holds a later revision. Nothing was published. */
  | { readonly status: "movedOn" }
  /** Not ready. A code with its places, as the panel of errors has them. */
  | { readonly status: "notReady"; readonly errors: readonly Problem[] }
  /** Too many in the last hour. Nothing was published. */
  | { readonly status: "tooOften" }
  /** The maker may not publish a first edition. */
  | { readonly status: "notAllowed" }
  | { readonly status: "tooNew" }
  | NotThere
  | NoAnswer;
export type EditionsAnswer =
  | {
      readonly status: "listed";
      readonly editions: readonly PublishedEdition[];
    }
  | NotThere
  | NoAnswer;
export type WithdrawAnswer =
  | { readonly status: "withdrawn"; readonly edition: PublishedEdition }
  | NotThere
  | NoAnswer;
export type RoomAnswer =
  | { readonly status: "open"; readonly room: Room }
  /** There is none, or none can be started: the edition was withdrawn or replaced. */
  | { readonly status: "none" }
  | NoAnswer;

/** For whoever is signed in. Every call answers, in a bounded time, and never throws. */
export interface PublishingPort {
  /**
   * Publish what the account holds at `revision`. `key` stands for one press of the button: the same
   * key again answers with the edition it made, so a press whose answer was lost is asked again.
   */
  publish(id: string, revision: number, key: string): Promise<PublishAnswer>;
  /** Latest first, withdrawn ones too. A puzzle in the trash still has them. */
  editions(id: string): Promise<EditionsAnswer>;
  /** Can be asked again: a withdrawn edition stays withdrawn. */
  withdraw(id: string, number: number): Promise<WithdrawAnswer>;
  /** Not to be asked again after a lost answer: that could make two. Look with `room` first. */
  startRoom(puzzleId: string): Promise<RoomAnswer>;
  /** The newest room the maker has going on this edition's puzzle. */
  room(puzzleId: string): Promise<RoomAnswer>;
}

// Publishing the open puzzle

/** Why the last thing asked for did not happen. */
export type PublishStop =
  | { readonly why: Hurdle | "movedOn" | "tooOften" | "notAllowed" }
  /** The account found errors in what it holds. */
  | { readonly why: "notReady"; readonly errors: readonly Problem[] }
  /** No room was started: the answer was lost and there is none, or the edition is not to be had. */
  | { readonly why: "noRoom" };

export type RoomState =
  /** Nobody has asked yet, or the asking is under way. */
  | { readonly step: "looking" }
  | { readonly step: "none" }
  | { readonly step: "starting" }
  | { readonly step: "open"; readonly room: Room };

export interface PublishingState {
  /** Latest first. Null: not known yet. */
  readonly editions: readonly PublishedEdition[] | null;
  /** Under way: waiting for the save, or asked and not answered. */
  readonly publishing: "saving" | "sent" | null;
  readonly withdrawing: boolean;
  /** Of the latest edition, unless it is withdrawn. */
  readonly room: RoomState;
  /** `printOf` what people solve now. Null: not known. */
  readonly print: string | null;
  readonly stop: PublishStop | null;
  /** Something is waiting for an answer, and why it has none. */
  readonly trouble: "offline" | "notSignedIn" | null;
}

export interface Publishing {
  read(): PublishingState;
  subscribe(listener: () => void): () => void;
  /** Publish the puzzle as it is on screen now. If it changes before the account has it, whoever
   * changed it, the press comes to nothing: half a word typed after it is not to be published. */
  publish(document: StudioDocument): Promise<void>;
  /** Take the latest edition back. */
  withdraw(): Promise<void>;
  startRoom(): Promise<void>;
  /** Back online, signed in, or looked at again: ask again now, and hear what another device did. */
  wake(): void;
  close(): void;
}

/** Why this puzzle cannot be published from here, whoever presses. */
export type CannotPublish =
  | Exclude<Hurdle, "noAccount" | "clash">
  | "signedOut"
  /** Signed in, without the Studio's feature. */
  | "notAllowed"
  /** Another tab is editing the puzzle. */
  | "elsewhere";
