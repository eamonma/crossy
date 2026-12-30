// The Studio's shared contracts: the types every part of `studio/` is written against. An open puzzle's
// own are the desk's (@crossy/studio-desk). A folder of the Studio imports another folder's work
// through these, never directly.
export type * from "@crossy/studio-desk/contracts";
export { FillError } from "@crossy/studio-desk";
export type * from "./definitions";
export type * from "./layout";
export type * from "./slots";
export type * from "./panel";
export type * from "./actions";
export type * from "./board";
export type * from "./account";
export type * from "./publishing";
export type * from "./versions";
export type * from "./online";
export * from "./repository";
export * from "./preferences";
export * from "./hooks";
