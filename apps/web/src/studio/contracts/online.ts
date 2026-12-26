// What an open puzzle can do with its account beyond being saved: be published, and go back to a kept
// version. A panel finds it in its services. It is absent where nothing can be sent.
import type { CannotPublish, Publishing, Room } from "./publishing";
import type { Versions } from "./versions";

export interface PuzzleOnline {
  readonly publishing: Publishing;
  readonly versions: Versions;
  /** Null: nothing about who is here, or where the puzzle is, stops it being published. */
  hurdle(): CannotPublish | null;
  /** Told when `hurdle` may say something else. */
  subscribe(listener: () => void): () => void;
  /** Ways over a hurdle. */
  saveToAccount(): void;
  editHere(): void;
  restore(): void;
  /** Go to where a person signs in, which comes back to this puzzle. */
  signIn(): void;
  /** The address that lets another person into a room, as its own share button gives it. */
  inviteHref(room: Room): string;
  /** The room itself, for its host. */
  roomHref(room: Room): string;
  now(): number;
}
