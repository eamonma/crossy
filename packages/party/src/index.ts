// Party mode's shared logic: pure functions over room playback and its followers
// (PROTOCOL.md section 9a).
// Imports @crossy/protocol and nothing else (party-is-pure, .dependency-cruiser.cjs).

export { stepPlayback, stepPlaybackWithReason } from "./step";
export type {
  PlaybackDrop,
  PlaybackDropReason,
  PlaybackStepResultWithReason,
} from "./step";
export { follow } from "./follow";
