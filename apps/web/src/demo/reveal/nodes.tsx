// Prototype only (`?demo=reveal`). The reveal's tree, in one place. The root is the specification;
// round one hangs three stagings from it; round two hangs three arrivals from 1b; Glaze hangs from
// Anvil and changes only the deed's squares. A later round adds children here (`1b.1`, `1b.2`) with
// only what they change: a child may override any part of its parent's look, and the parent
// stays as it was, viewable by its id.
import type { Arrival } from "./arrive";
import type { Tiles } from "./moment";
import type { StageKind } from "./stages";
import { makeTree } from "./tree";

export interface Look {
  /** Which staging draws the reveal (stages.tsx). */
  readonly stage: StageKind;
  /** How a reveal's title arrives (arrive.ts): in place, or big and then settling. */
  readonly arrival: Arrival;
  /** How the deed's squares are drawn (glaze.ts): flat light on the board, or porcelain tiles. */
  readonly tiles: Tiles;
}

export const TREE = makeTree<Look>(
  {
    id: "root",
    name: "The specification",
    pov: "A delayed reveal in about five to six seconds: the title, the deed in neutral ink, a held beat, then the name in colour. Replay order, the same reveal for everyone, Next on any phone, Place cards at rest.",
    look: { stage: "spotlight", arrival: "none", tiles: "flat" },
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
    {
      id: "1b.1",
      parent: "1b",
      name: "Anvil",
      pov: "The award drops like a weight: the title falls big onto the dimmed board, the board flinches, and once it has been read it glides down into Spotlight's band as the evidence lights.",
      weakest:
        "The fall is the loudest move in the whole reveal and it happens seven times in a minute; by the fourth title the room knows the joke, and a one-word title drops with the same weight as a region's.",
      look: { arrival: "anvil" },
    },
    {
      id: "1b.2",
      parent: "1b",
      name: "Stamp",
      pov: "The award is pressed into the board like an impression on a card: it comes down from oversized, the ink spreads and sinks in, then lifts and shrinks into the band.",
      weakest:
        "The ink and the deboss are fine detail; from the sofa at three metres they read as a soft glow, so the stamp lands more quietly than it means to, and the lift before the settle is easy to miss.",
      look: { arrival: "stamp" },
    },
    {
      id: "1b.3",
      parent: "1b",
      name: "Slam and stay",
      pov: "The title lands where it will live, at the band's line, and the stage comes to it: it shrinks in place while the board and the deed rise up to meet it.",
      weakest:
        "Big on the band's line puts the title in the lower third, over the board's foot rather than its middle; and the board sinks between titles to rise again, a move the eye notices more than the title.",
      look: { arrival: "slam" },
    },
    {
      id: "1b.1.1",
      parent: "1b.1",
      name: "Glaze",
      pov: "Keep the type flat and put the depth in the board: the deed's squares lift out as bare bisque, hang colourless through the beat, and the name glazes them in the person's colour as they drop back flush, so the board keeps the evidence.",
      weakest:
        "A tile is the size of a square, so on the TV a one-square title is one small lift on a big board; and the glaze cannot stay on the board between titles without showing colour before the next name, so it fades with each card and only comes back to stay at rest.",
      look: { tiles: "glaze" },
    },
  ],
);
