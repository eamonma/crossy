// Which look an ask gets. The ask's id is hashed with the name of each look and the highest wins
// (rendezvous hashing), so a look that is added takes a share of the asks and moves no other, and one that
// is taken out gives up its own. Everybody in a waiting room has the ask's id from the first answer, so
// friends always see the same look, and another try in the same room can bring another.
//
// ASCII in, whole numbers through, no clock and no chance.

/** FNV-1a over the text, then murmur3's last mix: the ids differ at one end and the names at the other,
 * and every bit has to matter. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function lookOf<Name extends string>(
  askId: string,
  names: readonly Name[],
): Name | null {
  let best: Name | null = null;
  let most = -1;
  for (const name of names) {
    const score = hash(`${name} ${askId}`);
    // Two that tie are told apart by name, so the list's order never matters.
    if (score > most || (score === most && best !== null && name < best)) {
      best = name;
      most = score;
    }
  }
  return best;
}

/** Deals a look's jokes and pictures: the same for everyone in the room, and other ones for the next ask. */
export const dealOf = (askId: string): number => hash(`deal ${askId}`);
