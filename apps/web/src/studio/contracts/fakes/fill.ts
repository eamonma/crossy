// The one place the opaque letter is made and read, until `@crossy/protocol/studio` owns it.
import type { Fill, Letters } from "../document";

export const toFill = (letters: string): Fill => letters as unknown as Fill;
export const fromFill = (fill: Fill): string => fill as unknown as string;

/** A to Z and 0 to 9 only, upper case, by ASCII (INV-1). */
export const lettersOf = (written: string): Letters =>
  written
    .replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32))
    .replace(/[^A-Z0-9]/g, "");
