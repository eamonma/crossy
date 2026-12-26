// Room-aware participant colors (DESIGN.md §8, D28; PROTOCOL.md §4, §6; design/identity/
// ROOM-COLORS.md). The wire `color` is display-only `#RRGGBB`: every client buckets its 24-bit
// value mod 12 into the frozen identity roster (vectors/identity/roster.json) and paints the
// slot's ground variant, never the raw value. The server used to emit a bare FNV-1a hash of the
// userId, so two members of one room could bucket to the same or a perceptually adjacent slot.
// D28 fixes that entirely in the emission: assign each member a roster slot spread across the
// room, then emit a wire value that buckets to it. The client contract is untouched.
//
// Since D40 a room keeps the slots it gave (`memberships.slot`), so a person can choose another and
// nobody else moves. What is kept, what is given on joining and what is free are here too, pinned by
// vectors/identity/kept-colors.json.
//
// Pinned by vectors/identity/room-colors.json (written before this implementation; the vector
// outranks this file, CLAUDE.md precedence). Lives in the protocol package because both services
// are apps and apps never import each other; the session's emitters all route through here.
// Arithmetic and ASCII comparisons only (INV-1), no imports, no IO; colors carry no board
// content (INV-6 untouched).

/** How many identity slots the roster holds (vectors/identity/roster.json, frozen). */
export const SLOT_COUNT = 12;

/**
 * The distance between roster slots that a collision spreads by: OKLab deltaE over the light-ground
 * hexes the roster FIRST had (violet, poppy, teal, magenta, ochre, cobalt, moss, rust, plum, cyan,
 * coral, slate), scaled by 1e5 and rounded to integers so every ordering comparison is exact in any
 * port.
 *
 * It does not follow vectors/identity/roster.json, whose hexes have changed since, and must not be
 * worked out again from them. A room from before slots were kept (D40) is assigned afresh on every
 * read, so different numbers would move people to another colour in rooms that already exist. The table decides who gets which slot
 * and nothing else; that the colours stand apart is held on the roster itself (roster.test.ts).
 * Symmetric, zero diagonal; the unit tests assert both, and that the numbers have not moved.
 */
export const SLOT_DELTA_E: readonly (readonly number[])[] = [
  [
    0, 29625, 21415, 19432, 30958, 6101, 27759, 24199, 10165, 17060, 26611,
    12030,
  ], // 0 violet
  [
    29625, 0, 26966, 13370, 11717, 33427, 21629, 9407, 23358, 27831, 5444,
    24066,
  ], // 1 orange
  [
    21415, 26966, 0, 26549, 21072, 19565, 9663, 22678, 23228, 6273, 25544,
    12996,
  ], // 2 teal
  [
    19432, 13370, 26549, 0, 21295, 24402, 25918, 10266, 11825, 25334, 11965,
    17855,
  ], // 3 pink
  [
    30958, 11717, 21072, 21295, 0, 33272, 13997, 16161, 27926, 22678, 11250,
    24227,
  ], // 4 gold
  [
    6101, 33427, 19565, 24402, 33272, 0, 27468, 27384, 14422, 15317, 30704,
    12043,
  ], // 5 blue
  [
    27759, 21629, 9663, 25918, 13997, 27468, 0, 19306, 26633, 14458, 21486,
    18017,
  ], // 6 green
  [
    24199, 9407, 22678, 10266, 16161, 27384, 19306, 0, 16585, 23978, 11566,
    16880,
  ], // 7 brown
  [
    10165, 23358, 23228, 11825, 27926, 14422, 26633, 16585, 0, 21135, 21740,
    10903,
  ], // 8 plum
  [
    17060, 27831, 6273, 25334, 22678, 15317, 14458, 23978, 21135, 0, 25285,
    12283,
  ], // 9 sky
  [
    26611, 5444, 25544, 11965, 11250, 30704, 21486, 11566, 21740, 25285, 0,
    22777,
  ], // 10 red
  [
    12030, 24066, 12996, 17855, 24227, 12043, 18017, 16880, 10903, 12283, 22777,
    0,
  ], // 11 slate
];

/** FNV-1a over the UTF-16 code units of `input`, returned as an unsigned 32-bit int. Moved
 * verbatim from apps/session/src/color.ts (D28); kept ASCII and arithmetic only so any port can
 * reproduce it. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // FNV prime 16777619, kept in 32-bit range via Math.imul.
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The 24-bit wire value formatted as `#RRGGBB`, uppercase (the one wire format, PROTOCOL.md §4). */
function formatWire(value24: number): string {
  return "#" + value24.toString(16).padStart(6, "0").toUpperCase();
}

/**
 * Map a user id to their stable, room-blind `#RRGGBB` hash color (DESIGN.md §8). This is the
 * pre-D28 emission, moved here from apps/session/src/color.ts; it is still the emitted bytes
 * whenever the member's preferred slot is free in their room, and the fallback for a user outside
 * any member list.
 */
export function colorForUser(userId: string): string {
  return formatWire(fnv1a(userId) & 0xffffff);
}

/** The roster slot the bare hash color buckets to: `(value % 12)`, the client rule the wire
 * contract freezes (vectors/identity/roster.json slotForWireColor). */
export function preferredSlot(userId: string): number {
  return (fnv1a(userId) & 0xffffff) % SLOT_COUNT;
}

/** The membership facts the assignment orders by. `joinedAt` is an ISO-8601 UTC instant; the
 * uniform format makes ASCII order time order. */
export interface RoomMember {
  readonly userId: string;
  readonly joinedAt: string;
  /** The slot the room keeps for them (D40, `memberships.slot`). Absent or null for a seat from before
   * slots were kept, which the rule below colours as it always did. */
  readonly slot?: number | null;
}

/** Whether a value names one of the roster's slots. */
export const isSlot = (v: unknown): v is number =>
  Number.isInteger(v) && Number(v) >= 0 && Number(v) < SLOT_COUNT;

/** ASCII (UTF-16 code unit) order; for the ASCII ids and uniform timestamps this compares, code
 * units are bytes (INV-1: no locale collation anywhere near this). */
function compareAscii(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = a.charCodeAt(i) - b.charCodeAt(i);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/**
 * Assign each member of one room a roster slot (D28; the exact semantics are pinned by
 * vectors/identity/room-colors.json). Members are processed in join order (`joinedAt` ascending,
 * `userId` ascending on ties), so an earlier member's slot never depends on a later joiner:
 *
 * - A member keeps their preferred slot (hash mod 12) when no one claimed it yet.
 * - On a collision they take the free slot maximizing the minimum SLOT_DELTA_E to every claimed
 *   slot; ties break to the lower slot index.
 * - Past twelve members duplicates are unavoidable: the candidates widen from "the free slots"
 *   to "the least-claimed slots" (the same set while any slot is free), scored by the same
 *   minimum distance to every *other* claimed slot, so the first duplicate lands on the most
 *   isolated color rather than piling anywhere.
 *
 * `given` holds colours decided before anyone came in (D37): a crew's people each keep one slot in
 * the crew's rooms, userId to slot. Every slot in it is claimed first, whether or not its person is a
 * member yet, so nobody else takes a colour whose person is still on their way and has to be
 * repainted when they arrive. A value that is no slot counts as not given. With nothing given the
 * result is the rule above, case for case.
 *
 * A member's own `slot` is one the room keeps (D40): claimed like `given`, and before it for the same
 * person. In a room where everybody has one, this only reads them back.
 *
 * Deterministic in the member set and `given` alone; the given order never matters. Returns userId
 * to slot, for members only.
 */
export function assignRoomSlots(
  members: readonly RoomMember[],
  given: Readonly<Record<string, number>> = {},
): ReadonlyMap<string, number> {
  const ordered = [...members].sort((a, b) => {
    const byJoin = compareAscii(a.joinedAt, b.joinedAt);
    return byJoin !== 0 ? byJoin : compareAscii(a.userId, b.userId);
  });
  const claims: number[] = new Array<number>(SLOT_COUNT).fill(0);
  const slots = new Map<string, number>();
  const kept = new Map(Object.entries(given).filter(([, s]) => isSlot(s)));
  for (const { userId, slot } of members)
    if (isSlot(slot)) kept.set(userId, slot);
  for (const slot of kept.values()) claims[slot]! += 1;
  for (const member of ordered) {
    const own = kept.get(member.userId);
    if (own !== undefined) {
      slots.set(member.userId, own);
      continue;
    }
    const slot = slotByRule(member.userId, claims);
    claims[slot]! += 1;
    // A duplicate userId (never emitted; memberships key on user) keeps the first assignment.
    if (!slots.has(member.userId)) slots.set(member.userId, slot);
  }
  return slots;
}

/** The preferred slot while nobody has claimed it, else the collision rule. */
function slotByRule(userId: string, claims: readonly number[]): number {
  const preferred = preferredSlot(userId);
  return claims[preferred] === 0 ? preferred : spreadSlot(claims);
}

/** The collision rule: among the least-claimed slots, maximize the minimum distance to every
 * other claimed slot; ties to the lower index. `claims` has at least one nonzero entry here (the
 * collided preferred slot), so every candidate scores against something. */
function spreadSlot(claims: readonly number[]): number {
  let leastClaimed = Infinity;
  for (const count of claims) {
    if (count < leastClaimed) leastClaimed = count;
  }
  let best = 0;
  let bestScore = -1;
  for (let candidate = 0; candidate < SLOT_COUNT; candidate++) {
    if (claims[candidate] !== leastClaimed) continue;
    let score = Infinity;
    for (let claimed = 0; claimed < SLOT_COUNT; claimed++) {
      if (claimed === candidate || claims[claimed] === 0) continue;
      const d = SLOT_DELTA_E[candidate]![claimed]!;
      if (d < score) score = d;
    }
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/** A slot for each person, by user id. */
export type Slots = Readonly<Record<string, number>>;

/** Who claims what for the purposes of `userId`: everyone else in the room, and everyone else with a
 * colour in the room's crew. Somebody whose two differ claims both. */
function claimedByOthers(userId: string, worn: Slots, held: Slots): number[] {
  const claims = new Array<number>(SLOT_COUNT).fill(0);
  for (const [id, slot] of Object.entries(worn))
    if (id !== userId) claims[slot]! += 1;
  for (const [id, slot] of Object.entries(held))
    if (id !== userId && worn[id] !== slot) claims[slot]! += 1;
  return claims;
}

/**
 * The slot a room keeps for somebody as they take a seat (D40): their colour in the room's crew, unless
 * somebody here wears it; else the last one they chose, if it is free; else the rule. `worn` is what the
 * people in the room wear and `held` what the crew's people have, those only asked included. For a room
 * of no crew and somebody who never chose, this is what `assignRoomSlots` gives the last to join. Pinned
 * by vectors/identity/kept-colors.json.
 */
export function slotOnJoining(
  userId: string,
  worn: Slots,
  held: Slots,
  chosen: number | null,
): number {
  const theirs = held[userId];
  if (theirs !== undefined && !Object.values(worn).includes(theirs))
    return theirs;
  const claims = claimedByOthers(userId, worn, held);
  if (chosen !== null && claims[chosen] === 0) return chosen;
  return slotByRule(userId, claims);
}

/** The slots somebody in a room may change to, ascending: those nobody else has, here or in the room's
 * crew. The one they wear now is not in it. */
export function freeSlots(
  userId: string,
  worn: Slots,
  held: Slots,
): readonly number[] {
  return claimedByOthers(userId, worn, held).flatMap((claims, slot) =>
    claims === 0 && worn[userId] !== slot ? [slot] : [],
  );
}

/**
 * The wire color for an assigned slot. When the slot is the member's preferred one, this is
 * byte-identical to the pre-D28 `colorForUser` emission. Otherwise the 24-bit hash value is
 * minimally adjusted so `(value % 12) === slot`: subtract the residue, add the slot, and drop by
 * one modulus step if that overflows 24 bits (subtracting 12 preserves the residue). The result
 * always stays within `#000000`..`#FFFFFF` because `value - value % 12` is non-negative.
 */
export function wireColorForSlot(userId: string, slot: number): string {
  const value = fnv1a(userId) & 0xffffff;
  const residue = value % SLOT_COUNT;
  if (residue === slot) return formatWire(value);
  let adjusted = value - residue + slot;
  if (adjusted > 0xffffff) adjusted -= SLOT_COUNT;
  return formatWire(adjusted);
}

/**
 * The one call the emitters make (PROTOCOL.md §4 participants, §6 playerConnected, the Live
 * Activity content-state): room-aware wire colors for every member, userId to `#RRGGBB`. A kept
 * preferred slot emits today's exact hash bytes; a reassigned one buckets to the assigned slot.
 * `given` is `assignRoomSlots`'s: a crew's colours, claimed first (D37).
 */
export function assignRoomColors(
  members: readonly RoomMember[],
  given: Readonly<Record<string, number>> = {},
): ReadonlyMap<string, string> {
  const colors = new Map<string, string>();
  for (const [userId, slot] of assignRoomSlots(members, given)) {
    colors.set(userId, wireColorForSlot(userId, slot));
  }
  return colors;
}
