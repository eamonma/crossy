---
status: normative
---

# vectors/identity

The cross-client player identity palette (DESIGN.md §8).

The server assigns each player a stable wire color, `colorForUser(userId)` in
`packages/protocol/src/room-colors.ts`: an FNV-1a hash of the userId rendered as `#RRGGBB`,
spread room-aware before emission (D28, `room-colors.json` below). That raw value is not
what a client paints. Every client buckets the wire color to one of twelve curated slots,
`slot = (value % 12)`, and paints the slot's light- or dark-ground variant. So one player
reads as the same color everywhere: the web board and its post-game mosaic, the push
surfaces, and iOS.

`roster.json` freezes that contract:

- `slots` — the twelve slots in canonical order, each with its `light` and `dark` hex. The
  hexes may be tuned; the order and the count may not, since a slot is who wears it. No two
  colours are closer than 0.12 in OKLab, by day or by night
  (`packages/protocol/src/roster.test.ts`), and a change here is a change in every copy below.
- `slotForWireColor` — `wire -> slot` cases pinning the `value % 12` bucketing (including the
  wrap at 12 and the fact that a roster hex does not round-trip to its own slot).

## Who reads it

- Web: `apps/web/src/ui/identityRoster.test.ts` pins `IDENTITY_ROSTER` and `slotForWireColor`
  in `apps/web/src/ui/identityRoster.ts` to this file.
- API: `apps/api/src/share/identityRoster.test.ts` does the same for the share card's copy.

`apps/session/src/push/roster.ts`, iOS `IdentityRoster.swift` and Android `IdentityRoster.kt` carry
their own copies today, each pinned by a local test to the same values. Pointing those tests at
this vector is a clean follow-up that makes all five provably identical from one source.

## room-colors.json

The room-aware color spread (DESIGN.md D28, `design/identity/ROOM-COLORS.md`): the server-side
slot assignment that keeps two members of one room off the same or perceptually adjacent
roster slots while the client bucketing above stays frozen. One cluster, `assignRoomColors`.
Each case gives the room's members (`userId`, `joinedAt`; listed in any order, the assignment
sorts by joinedAt then userId, ASCII byte order, INV-1) and asserts the assigned `slot` per
member plus the emitted `wire` string where pinned (the assertion rule: an absent field is
unasserted). The cases pin: kept preferred slots emitting today's exact hash bytes; a
two-member collision bumping the second joiner to the farthest free slot; a six-member room;
the equal-`joinedAt` tie-break by userId; and a thirteen-member wrap where duplicates land on
the most isolated slot and no earlier member repaints.

The cases named "given first" add `given.slots`, a map of userId to slot decided before anyone came
in: a crew's colours in the crew's rooms (PROTOCOL.md section 12d, DESIGN.md D37). Every slot in the
map is claimed first, whether or not its person is listed as a member, so a colour is held for someone
still on their way and nobody repaints when they arrive. Without the key, or with an empty map, the
assignment is the one above.

Consumer: `packages/protocol/src/room-colors.test.ts` runs every case against
`assignRoomSlots` / `assignRoomColors` in `packages/protocol/src/room-colors.ts`, the one
implementation every session color emitter routes through.

## kept-colors.json

What a room does with the colours above once they are given (DESIGN.md D40, PROTOCOL.md section 12g):
it keeps them, and a person can choose another. Three clusters:

- `roomColors`: what is read. As in `room-colors.json`, but a member can carry `slot`, the one the room
  keeps for them. It stands, it is claimed before the rule begins, and it comes before `given.slots` for
  the same person. A null or absent `slot` is a seat from before slots were kept.
- `slotOnJoining`: what is written when somebody takes a seat. `worn` is userId to slot in the room,
  `held` the same in the room's crew, and `chosen` the last colour they chose, or null.
- `freeSlots`: what somebody may change to, ascending.

Consumer: the same test file, `packages/protocol/src/room-colors.test.ts`. The phones work out only what
a room will give before there is one, by `room-colors.json`, so they need none of this.

## display-name.json

The display-name spec (DESIGN.md name-onboarding §5, PROTOCOL.md §12). A bare array of cases,
each with an `intent` (`canonicalize` or `sanitize`), an `input`, and a `then`. The
`canonicalize` cases run the input through the authoritative canonicalize (Unicode NFC, trim
Unicode White_Space, collapse internal whitespace runs to one space) plus validate, and assert
`{ ok: true, value }` or `{ ok: false, code }` where the code is `NAME_REQUIRED`,
`NAME_TOO_LONG`, or `NAME_INVALID`. The `sanitize` cases run the per-keystroke edge filter
(strip disallowed scalars, cap graphemes, no trim or collapse) and assert the resulting
`{ value }`, so the keystroke path is pinned distinctly from the submit path (R6). Length is in
extended grapheme clusters; a ZWJ family emoji and a regional-indicator flag each count as one
(R7). Casing is preserved: INV-1 (ASCII-only casing) is cell-values only and does NOT apply to
names.

Consumers, each pinned by a local test that runs this file:

- API validator: `apps/api/src/identity/display-name.ts`
  (`apps/api/src/identity/display-name.test.ts`).
- Web sanitizer: `apps/web/src/profile/name.ts` (`apps/web/src/profile/name.test.ts`).
- iOS sanitizer: `apps/ios/Sources/CrossyUI/DisplayNameEntry.swift`
  (`apps/ios/Tests/CrossyUITests`).

The API and web share the spec constants from `@crossy/protocol` (`MAX_DISPLAY_NAME_GRAPHEMES`,
the disallowed-scalar ranges); iOS re-declares them and is pinned here by the shared vector.
