// Prototype only (`?demo=reveal`). The reveal's tree, in one place. The root is the specification;
// round one hangs three stagings from it. A later round adds children here (`1b.1`, `1b.2`) with
// only what they change: a child may override any part of its parent's look, and the parent
// stays as it was, viewable by its id.
import type { StageKind } from "./stages";
import { makeTree } from "./tree";

export interface Look {
  /** Which staging draws the reveal (stages.tsx). */
  readonly stage: StageKind;
}

export const TREE = makeTree<Look>(
  {
    id: "root",
    name: "The specification",
    pov: "A delayed reveal in about five to six seconds: the title, the deed in neutral ink, a held beat, then the name in colour. Replay order, the same reveal for everyone, Next on any phone, Place cards at rest.",
    look: { stage: "spotlight" },
  },
  [
    {
      id: "1a",
      parent: "root",
      name: "Envelope",
      pov: "The award is the words: the title set large like a name read from a card, the board a ghost that only holds the evidence.",
      weakest:
        "The ghost board is small, so on the TV the deed's squares are a pattern of light, not a place you can point to; a region title reads, a seven-square word barely does.",
      look: { stage: "envelope" },
    },
    {
      id: "1b",
      parent: "root",
      name: "Spotlight",
      pov: "The board is the stage: the evidence is lit where it happened, and the name lands on it, so the room's eyes never leave the grid.",
      weakest:
        "The caption band is a subtitle, so the title loses its ceremony: it reads as a line about the board, not an award being opened.",
      look: { stage: "spotlight" },
    },
    {
      id: "1c",
      parent: "root",
      name: "The company",
      pov: "The suspense is the people: every face on screen, equal and dimmed through the beat, until one lights, as the real faces in the room turn.",
      weakest:
        "Two places to look: the board on one side, the faces under it, and the words on the other; on a phone the faces strip is small enough to need a glance down.",
      look: { stage: "company" },
    },
  ],
);
