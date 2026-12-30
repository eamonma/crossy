// Autofill for one open puzzle. What the rest of the Studio sees of it is contracts/autofill.ts.
export { createAutofillSession } from "./session";
export type { AutofillDeps, OwnedAutofillSession } from "./session";
export { createSearchedPuzzles } from "./searched";
export { suggestedIn } from "./request";
export { useAutofill } from "./useAutofill";
export {
  entryAt,
  entryIn,
  hardestEntry,
  otherWords,
  samePlace,
  spellIn,
  squaresAround,
  squaresToClear,
  wordsLeft,
} from "./entries";
