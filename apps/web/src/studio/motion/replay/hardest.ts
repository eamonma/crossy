// The entries still to fill, in the order the search takes them. The rule is the search's own
// (packages/fill, search.ts): words left, over the times words ran out there plus one, and the
// longest breaks a tie.
import type { TraceState } from "@crossy/studio-desk";
import type { Run } from "./run";

export interface Hard {
  readonly slot: number;
  readonly words: number;
  /** How often words ran out where it crosses another. */
  readonly ranOut: number;
  readonly result: number;
}

export function hardest(
  { fill, wanted }: Run,
  { counts, fails }: TraceState,
): Hard[] {
  const long = (slot: number) => fill!.open.slots[slot]!.offsets.at(-1)!;
  return [...wanted]
    .filter((slot) => counts[slot]! > 1)
    .map((slot) => ({
      slot,
      words: counts[slot]!,
      ranOut: fails[slot]!,
      result: counts[slot]! / (fails[slot]! + 1),
    }))
    .sort((a, b) => a.result - b.result || long(b.slot) - long(a.slot));
}
