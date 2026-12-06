// The terminal room's chrome rules, kept pure so LiveApp only places what they decide (the
// mosaicIsolation.ts split). A completed or abandoned room freezes mutations, not navigation
// (input/actions.ts `frozen`); these say what the phone shows in place of the live solve chrome.
import type { GameStatus } from "@crossy/protocol";
import type { PanelTab } from "./PanelTabs";

/**
 * The tab the phone's clue-bar entry opens the bottom sheet on. A completed room opens Analysis,
 * the default post-game tab (ANALYSIS.md, amended 2026-07-13), so the button labelled "clues and
 * analysis" lands on the analysis with Clues one tap away. Every other status has no Analysis tab.
 */
export function sheetEntryTab(status: GameStatus): PanelTab {
  return status === "completed" ? "analysis" : "clues";
}

/**
 * True when the phone's on-screen keyboard leaves the room: any terminal status, where every key
 * would be dead under a frozen board. Desktop never shows it, so a terminal room reads the same at
 * both widths (the iOS `RoomTerminal.deckRetired` rule).
 */
export function keyboardRetired(status: GameStatus): boolean {
  return status !== "ongoing";
}

/** The abandoned room's one line, the lexicon sentence verbatim (EXPERIENCE.md section 5; iOS and
 * Android `RoomTerminal.abandonedNotice`), so the three clients say the same thing. */
export const ABANDONED_NOTICE = "The host ended this game";

/** True when a host ended the room: terminal and quiet, one line (RETHINK.md R10). */
export function showsAbandonedNotice(status: GameStatus): boolean {
  return status === "abandoned";
}
