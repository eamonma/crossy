// The maker (design/slop/ARCHITECTURE.md section 2): from a few typed words to a puzzle that compiles. Pure:
// the model, the builder's threads, the words, the clock and the seed are handed in. node/ has the parts
// that read a disk or start a thread.
export { make, runStep } from "./make";
export type {
  GridPort,
  ModelCall,
  ModelPort,
  ModelReply,
  Tools,
  WordsPort,
} from "./ports";
export { NEW_WORK, ran, spent, STEPS } from "./work";
export type * from "./work";
