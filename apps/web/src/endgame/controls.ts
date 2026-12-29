// What the finished room's controls do, where more than one place does it: the bar's play button
// and the clue list (EndgameBar.tsx, CluePage.tsx), and their rows in the command menu
// (EndgameCommands.tsx).
import { Copy } from "@crossy/copy/web";
import type { EndgamePlayer, Snapshot } from "./player";
import type { ClueRef } from "./wire";

/** What the play button does now: plays or pauses the solve or, with a word open, its replay. */
export type PlayOffer = "play" | "pause" | "resumeWord" | "pauseWord";

export function playOffer(
  snap: Pick<Snapshot, "storyKey" | "storyRunning" | "playing">,
): PlayOffer {
  if (snap.storyKey !== null)
    return snap.storyRunning ? "pauseWord" : "resumeWord";
  return snap.playing ? "pause" : "play";
}

export const PLAY_LABEL: Readonly<Record<PlayOffer, string>> = {
  play: Copy.endgame.play.start,
  pause: Copy.endgame.play.pause,
  resumeWord: Copy.endgame.word.resumeReplay,
  pauseWord: Copy.endgame.word.pauseReplay,
};

/** A clue chosen from a list of them: its word opens, and the list's preview of it goes. */
export function chooseClue(engine: EndgamePlayer, clue: ClueRef): void {
  engine.hover(null);
  engine.openClue(clue);
}
