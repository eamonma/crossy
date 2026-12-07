// The share card's date, apart from its words: the English month names and the date order are a
// format, left for the round that decides dates with translations (the copy catalog's "Left for
// later"). Kept in this one small file so shareCardData.ts holds no English and sits under the
// copy ratchet's helper scan.

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** "Jul 17, 2026" from the client clock: fixed English month names, so the string is
 * stable across devices (a display string, never compared; INV-1 untouched). */
export function formatShareDate(d: Date): string {
  return `${MONTHS[d.getMonth()]!} ${d.getDate()}, ${d.getFullYear()}`;
}
