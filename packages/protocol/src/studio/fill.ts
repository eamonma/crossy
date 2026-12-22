// The letters in a maker's square (design/studio/ARCHITECTURE.md, section 5.3; INV-S10).

declare const fillBrand: unique symbol;

/**
 * The letter or letters in a square; more than one is a rebus. In JSON it is a plain string. In
 * TypeScript it is opaque: it cannot be assigned to a string field, so no payload a solver
 * receives can hold one by accident. Only Studio code can import this module (the
 * studio-document-stays-in-the-studio boundary rule), so only Studio code can read one.
 */
export type Fill = { readonly [fillBrand]: true };

/** 1 to 10 letters, A to Z and 0 to 9 (PROTOCOL.md section 4, "Values"). The caller checks. */
export function toFill(letters: string): Fill {
  return letters as unknown as Fill;
}

export function fromFill(fill: Fill): string {
  return fill as unknown as string;
}
