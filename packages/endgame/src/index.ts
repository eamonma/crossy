// @crossy/endgame: the pure functions behind the endgame's two routes
// (design/post-game/ENDGAME.md section 8). Server-side only. apps/api is the one importer
// (the endgame-only-in-api boundary rule): a device that ran any of this would be deciding
// what is told, which is the server's. It imports @crossy/engine and nothing else
// (endgame-is-pure), so a sitting and correctness each keep their one definition.
export { playLog } from "./play-log";
export type {
  ClueRef,
  PlayLog,
  PlayLogEvent,
  PlayLogRow,
  Word,
} from "./play-log";
