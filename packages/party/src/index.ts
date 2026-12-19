// Party mode's shared logic: pure functions over room playback and its followers
// (PROTOCOL.md section 9a), and over the TV's screen options (section 9b).
// Imports @crossy/protocol and nothing else (party-is-pure, .dependency-cruiser.cjs).

export { stepPlayback, stepPlaybackWithReason } from "./step";
export type {
  PlaybackDrop,
  PlaybackDropReason,
  PlaybackStepResultWithReason,
} from "./step";
export {
  screenOptionsBoard,
  stepScreenOptions,
  stepScreenOptionsWithReason,
} from "./screenOptions";
export type {
  ScreenOptionsDrop,
  ScreenOptionsDropReason,
  ScreenOptionsStepResultWithReason,
} from "./screenOptions";
export { follow } from "./follow";
