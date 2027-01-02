// A maker's words for how a puzzle should look: what the model is told, and how its answer is read as it comes
// (design/studio/DESCRIBE.md).
export { readLookAnswer, withWords, wordsToCheck } from "./answer";
export type { LookAnswer, LookAsk, LookTask } from "./answer";
export { lookSystem, lookUser } from "./prompts";
export { soFar } from "./soFar";
