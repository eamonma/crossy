// The terminal room's chrome rules, kept pure so LiveApp only places what they decide (the
// roomActions.ts split). A completed or abandoned room freezes mutations, not navigation
// (keyEffect of @crossy/typing `frozen`); these say what the phone shows in place of the live solve chrome.
import type { GameStatus } from "@crossy/protocol";

/**
 * True when the phone's on-screen keyboard leaves the room: any terminal status, where every key
 * would be dead under a frozen board. Desktop never shows it, so a terminal room reads the same at
 * both widths (the iOS `RoomTerminal.deckRetired` rule).
 */
export function keyboardRetired(status: GameStatus): boolean {
  return status !== "ongoing";
}

/** True when a host ended the room: terminal and quiet, one line (RETHINK.md R10). */
export function showsAbandonedNotice(status: GameStatus): boolean {
  return status === "abandoned";
}
