// Screen options (PROTOCOL.md §9b): what the room's TV shows on demand, the open clues and the
// join code. One presence-family command, one notice and one snapshot field. The step's contract
// is screen-options-step.ts.
//
// The command is a member of `ClientMessage` and the notice of `ServerMessage`. The codec checks
// their shape only; every rule beyond shape is the step's, which drops what it refuses.

/** The room's two switches (PROTOCOL.md §9b), in the actor's memory only, never persisted. */
export interface ScreenOptions {
  /** The TV hands its screen to the clues that still have an empty square. */
  readonly openClues: boolean;
  /** The TV shows the room's join QR and its code. */
  readonly joinCode: boolean;
}

/** Both off: where every room starts, and what a game that is not ongoing reports (§9b). */
export const SCREEN_OPTIONS_OFF: ScreenOptions = Object.freeze({
  openClues: false,
  joinCode: false,
});

/**
 * `board.screenOptions` (PROTOCOL.md §4, §9b): the two switches, plus the room's invite code while
 * the join code is on, so a TV that never saw the lobby can draw the QR. `inviteCode` is absent
 * whenever `joinCode` is false, never `null`.
 */
export interface BoardScreenOptions extends ScreenOptions {
  readonly inviteCode?: string;
}

/**
 * Turn what the room's TV shows on or off (PROTOCOL.md §5, §9b). Presence family: no `commandId`,
 * no `seq`, no error reply. Each flag is optional and one left out keeps its value; a command with
 * neither is dropped by the step.
 */
export interface SetScreenOptionsMessage {
  readonly type: "setScreenOptions";
  readonly openClues?: boolean;
  readonly joinCode?: boolean;
}

/**
 * A member changed the room's screen options (PROTOCOL.md §6, §9b): the new `board.screenOptions`.
 * Sent to every connection of the room, the sender's and every seat's included, and applied as it
 * arrives: there is no ordering number.
 */
export interface ScreenOptionsNotice extends BoardScreenOptions {
  readonly type: "screenOptions";
}

/** Per socket, at most this many `setScreenOptions` a second; excess dropped (PROTOCOL.md §9b). */
export const SCREEN_OPTIONS_MAX_PER_SECOND = 10;
