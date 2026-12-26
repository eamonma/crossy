// The cross-client player identity palette (DESIGN.md §8, frozen in vectors/identity/roster.json).
// The server ships each player a stable wire color (`#RRGGBB`, apps/session color.ts colorForUser:
// an FNV-1a hash of the userId). A client does NOT paint that raw hash. It buckets the wire color to
// one of twelve curated slots and paints the slot's light- or dark-ground variant, so one player
// reads as the SAME color on web, in push (apps/session push/roster.ts), and on iOS (apps/ios
// CrossyDesign IdentityRoster.swift). This module is web's copy of that table and the bucketing;
// identityRoster.test.ts pins both to the vector so the three clients cannot drift.
//
// Named identityRoster.ts with no IdentityRoster.tsx beside it, so the case-collision rule the other
// ui/*.ts cores cite (TS1149) never bites.

/** One identity slot: a display name and its two ground variants (the same hex a client paints). */
export interface IdentitySlot {
  readonly name: string;
  /** The variant painted on a light ground (data-theme="light" / the default). */
  readonly light: string;
  /** The variant painted on a dark ground (data-theme="dark"). */
  readonly dark: string;
}

/** The twelve identity slots, in canonical slot order (vectors/identity/roster.json). Light and dark
 * are hand-tuned to read at the same weight on either ground; the dark column matches apps/session
 * push/roster.ts ROSTER_DARK_GROUND and iOS IdentityRoster.swift. */
export const IDENTITY_ROSTER: readonly IdentitySlot[] = [
  { name: "violet", light: "#8B68E8", dark: "#C0A8FF" },
  { name: "orange", light: "#F56C2A", dark: "#FF7C00" },
  { name: "teal", light: "#01887E", dark: "#16C2A5" },
  { name: "pink", light: "#E5619D", dark: "#FF8CC0" },
  { name: "gold", light: "#C29C0C", dark: "#E9B12C" },
  { name: "blue", light: "#0A6ADB", dark: "#5295FE" },
  { name: "green", light: "#599D33", dark: "#93C850" },
  { name: "brown", light: "#98551B", dark: "#B98963" },
  { name: "plum", light: "#883498", dark: "#C56ED6" },
  { name: "sky", light: "#37A5D3", dark: "#68C3ED" },
  { name: "red", light: "#D32C3B", dark: "#FC596C" },
  { name: "slate", light: "#485570", dark: "#9698BA" },
];

/**
 * The slot a wire color buckets to: the 24-bit value of a `#RRGGBB` string modulo the roster size,
 * the exact rule apps/session push/roster.ts slotForWireColor and iOS IdentityRoster.slot(forWireColor:)
 * use, so all three land on the same slot for one wire color. Returns null for a malformed string
 * (wrong length, missing `#`, or a non-hex digit), so a caller can fall back rather than paint a
 * wrong slot. ASCII digits only (INV-1): the parse never touches locale casing.
 */
export function slotForWireColor(wireColor: string): number | null {
  if (wireColor.length !== 7 || wireColor.charCodeAt(0) !== 0x23 /* '#' */) {
    return null;
  }
  let value = 0;
  for (let i = 1; i < 7; i += 1) {
    const c = wireColor.charCodeAt(i);
    let digit: number;
    if (c >= 0x30 && c <= 0x39)
      digit = c - 0x30; // 0-9
    else if (c >= 0x41 && c <= 0x46)
      digit = c - 0x41 + 10; // A-F
    else if (c >= 0x61 && c <= 0x66)
      digit = c - 0x61 + 10; // a-f
    else return null;
    value = (value << 4) | digit;
  }
  return value % IDENTITY_ROSTER.length;
}

/**
 * Resolve a wire color to the hex a client paints on the given ground: the bucketed slot's light- or
 * dark-ground variant. A malformed wire color (no slot) falls back to the string itself, so a bad
 * input degrades to "paint what you were given" rather than crashing or blanking a cell.
 */
export function identityColor(wireColor: string, isDark: boolean): string {
  const slot = slotForWireColor(wireColor);
  if (slot === null) return wireColor;
  const s = IDENTITY_ROSTER[slot]!;
  return isDark ? s.dark : s.light;
}
