// What a word means (design/studio/ARCHITECTURE.md): the shape of a definition, how one is read from the
// files, and where the files are. Safe in a browser: the files themselves are never imported here, only
// asked for. pack.ts, which holds all of them, and local.ts, which reads them for a service, are entries
// of their own for Node.
export type * from "./types";
export * from "./meaning";
export * from "./definitionSet";
export { createStaticDefinitionSource } from "./staticSource";
