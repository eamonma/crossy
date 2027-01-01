// @crossy/protocol: the shared wire contract (PROTOCOL.md §§2-6, §11). This package depends on
// nothing and everything depends on it (DESIGN.md §4). Exported TypeScript types stand alone; the
// codec validates frames with hand-rolled guards, so a Swift port can mirror the same shapes via
// Codable and the conformance vectors without a schema library to reproduce.

// PROTOCOL.md §2, §14: the current protocol version. The server supports N and N-1.
export const PROTOCOL_VERSION = 1;

export * from "./values";
export * from "./printing";
export * from "./art";
export * from "./ending";
export * from "./puzzle";
export * from "./puzzle-files";
export * from "./board";
export * from "./playback";
export * from "./playback-step";
export * from "./screen-options";
export * from "./screen-options-step";
export * from "./follow";
export * from "./seat";
export * from "./seat-gate";
export * from "./live-activity";
export * from "./errors";
export * from "./messages";
export * from "./codec";
export * from "./display-name";
export * from "./plain-letters";
export * from "./features";
export * from "./room-colors";
export * from "./room-colour";
export * from "./reactions";
export * from "./flare";
export * from "./crews";
export * from "./slop";
export * from "./plans";
export * from "./device";
export * from "./web-push";
export * from "./asks";
