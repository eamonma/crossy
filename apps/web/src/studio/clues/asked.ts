// Something outside the Clues panel asked for one entry's clue to be written: Show on an error, a
// row in To do. The panel then opens that clue, whatever it was showing.
import { createSource } from "../../grid/source";

/** Counts the times it was asked. */
export const clueAsked = createSource(0);
export const askForClue = (): void => clueAsked.set(clueAsked.read() + 1);
