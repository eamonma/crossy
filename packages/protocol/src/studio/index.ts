// @crossy/protocol/studio: a maker's puzzle. A subpath of its own, never re-exported by the
// package's index, because it holds letters no solver may see (INV-S10).
export type * from "./document";
export type * from "./wire";
export { fromFill, toFill } from "./fill";
export type { Fill } from "./fill";
