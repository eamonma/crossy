// The phone keys' geometry, as data. The sizes below are styles.css's (--key-hit, --key-gap,
// --key-columns), which lays the keys out and makes the phone's board room for them; the tests
// hold the two together. Each row is a grid of KEY_COLUMNS half keys with no gap: a
// key's cell is its whole hit area, and the cap drawn inside it is inset by half the gap, so the
// gap reads between the caps while a touch anywhere in it still lands on a key.
//
// As on a phone's own keyboard, every letter's cap is one key wide on every row. The middle row's
// nine letters leave half a key at each end; A and L take it into their hit areas, their caps still
// one key wide and in line. Rebus leads the bottom row in a room (pencil where there is no rebus)
// and delete ends it, each a key and a half, where a thumb finds shift and delete on a phone.

/** The rows' width in half keys: the top row's ten letters. */
export const KEY_COLUMNS = 20;

/** A key's hit area, top to bottom: past the 44 px touch floor, with the cap inside it. */
export const KEY_HIT_PX = 48;

/** The gap between two caps, row to row and side to side. Half of it insets each cap. */
export const KEY_GAP_PX = 6;

export type KeyKind = "letter" | "pencil" | "rebus" | "delete" | "spacer";

/** What leads the bottom row: the rebus key in a room (design/solve/REBUS.md R1, where iOS and
 * Android put it), pencil where there is no rebus, or nothing. */
export type LeadKey = "rebus" | "pencil" | null;

export interface KeySlot {
  kind: KeyKind;
  /** The letter a letter key types; empty for the others. */
  key: string;
  /** The hit area's width in half keys. */
  span: number;
  /** The cap's width in half keys. */
  cap: number;
  /** The row's end a key's hit area reaches past its cap: A's the start, L's the end. Its cap
   * stands at the other side of its cell, beside S or K, in line with the row above. */
  flank?: "start" | "end";
}

const letters = (row: string): KeySlot[] =>
  row.split("").map((key) => ({ kind: "letter", key, span: 2, cap: 2 }));

/** The three rows, top to bottom. With no lead key its slot stays, empty, so Z to M never move. */
export function keyRows(lead: LeadKey): KeySlot[][] {
  const middle = letters("ASDFGHJKL");
  middle[0] = { ...middle[0]!, span: 3, flank: "start" };
  middle[8] = { ...middle[8]!, span: 3, flank: "end" };
  return [
    letters("QWERTYUIOP"),
    middle,
    [
      { kind: lead ?? "spacer", key: "", span: 3, cap: 3 },
      ...letters("ZXCVBNM"),
      { kind: "delete", key: "", span: 3, cap: 3 },
    ],
  ];
}
