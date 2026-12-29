// Test support: synthetic cells-words fixtures. Every answer and clue here is invented; no
// real puzzle content is ever committed (DESIGN.md section 7). The shape is the format's:
// a flat row-major `cells` array, a `width`, and one entry in `words` per slot.

/** A synthetic 2x2 document in the cells-words shape. */
export const syntheticCellsWords = {
  title: "Synthetic Daily",
  description: "Synthetic Theme",
  creator: "Synthetic Constructor",
  copyright: "2026",
  puzzleId: "synthetic-1",
  width: 2,
  cells: [
    { answer: "A", number: "1" },
    { answer: "B", number: "2", circle: true },
    { answer: "C", number: "3" },
    { type: "locked" },
  ],
  words: [
    { clue: "Synthetic across", direction: "across", indexes: [0, 1] },
    { clue: "Synthetic down", direction: "down", indexes: [0, 2] },
  ],
};

/** The same document serialized as the response body carries it. */
export const syntheticCellsWordsResponse = JSON.stringify(syntheticCellsWords);
