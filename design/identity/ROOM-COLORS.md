---
status: normative
verified: 133db08
---

# Room-aware color spread

Status: plan of record. Date: 2026-07-16. Decision: D28 (DESIGN.md registry).
Companion: `vectors/identity/roster.json` freezes the palette and the client bucketing
this document deliberately leaves untouched; `vectors/identity/room-colors.json` pins the
assignment below and was written before the implementation.

## Problem

Each participant's `color` is a stateless FNV-1a hash of `user_id` emitted as `#RRGGBB`.
Every client buckets that value mod 12 into the frozen 12-slot identity roster and paints
the slot's ground variant. Nothing is room-aware, so two players in one room can land on
the same slot (identical color) or on perceptually adjacent slots (in the palette of the
day, poppy next to coral next to rust, teal next to cyan, cobalt next to slate). The owner
cannot tell players apart on the grid.

## Shape

Clients never paint the wire color; they only bucket it. So the server does all the work
and no client changes a line. When emitting a participant's color, the session computes
the member's preferred slot (the hash bucket, unchanged) and, if that slot is already
claimed in the room, reassigns to the free slot most perceptually distant from every
claimed slot. It then emits a wire color whose 24-bit value buckets to the assigned slot.
Web, iOS, and the Live Activity push keep bucketing mod 12; `roster.json` stays frozen.

## Rules

1. **Join order.** Members are processed by `joined_at` ascending, ties by `user_id`
   ascending, ASCII byte order (INV-1). Earlier members always keep their color; a new
   joiner never repaints anyone.
2. **Preferred first.** The first member gets their preferred slot,
   `(fnv1a(userId) & 0xffffff) % 12`. Each later member keeps their preferred slot when
   it is free.
3. **Spread on collision.** A collided member takes the free slot maximizing the minimum
   perceptual distance to every claimed slot; ties break to the lower slot index. Fully
   deterministic.
4. **Past twelve members** duplicates are unavoidable. The candidates widen to the
   least-claimed slots (which is exactly "the free slots" while any exist, so rule 3 is
   the same rule), scored by the same minimum distance to every other claimed slot. Once
   every slot is claimed this picks the most isolated color first. No further special
   case.
5. **Distance** is a precomputed 12x12 table of pairwise OKLab deltaE between the
   light-ground roster hexes (`vectors/identity/roster.json`), scaled to integers so
   ordering is exact in any port. Computed offline; the table is committed as a constant
   in `packages/protocol` with its provenance noted. The table is of the first palette's
   hexes and stays as it is: the roster's hexes changed on 2026-12-25 and it did not follow.
   Assignment recomputes on every read, so a table worked out again would move people to
   another slot in rooms that already exist. It now only says who gets which slot, and a test
   holds it still. How far apart the colours are is held on the palette itself: no two closer
   than 0.12 in OKLab on either ground.
6. **Wire emission.** A kept preferred slot emits today's exact hash bytes, so the common
   case is byte-identical to the old emitter. A reassigned slot emits the hash minimally
   adjusted so `(value % 12) == slot`: `value - value % 12 + slot`, minus 12 if that
   overflows 24 bits. Same `#RRGGBB` formatting as before.
7. **What a room keeps comes first** (D40). A person's slot is written down when they take
   their seat (`memberships.slot`) and changes only when they choose another. On a read it
   is claimed before rule 1 begins, like the colours of rule 8, and before those for the
   same person. In a room where everyone has one, a read only reads. Which slot is written is:
   their colour in the room's crew, unless somebody here wears it; the last one they chose, if
   it is free here; else rules 1 to 5. A room from before has none kept, so it is worked out
   as it was, and written down unchanged before anyone next comes in, goes or chooses.
   `vectors/identity/kept-colors.json` pins what is read, what is written and what is free.
8. **Colours given first** (D37, `design/crews/ARCHITECTURE.md`). A crew's people each keep one
   slot in the crew's rooms, decided before anyone comes in. Those slots are all claimed before
   rule 1 begins, whether or not their people are in the room yet, and each such person wears
   theirs. Everyone else follows rules 1 to 5. With nothing given nothing changes. Since rule 7
   this decides only for seats with no slot of their own.

## Where it lives

The assignment is a pure function in `packages/protocol` (`room-colors.ts`), because both
services are apps and apps never import each other. The FNV-1a hash moves there from
`apps/session/src/color.ts` (inward dependency, legal), and the session re-imports it.
Every color emitter routes through the shared function: the section 4 board payload, the
section 6 `playerConnected` notice (assigned against the same full member list, so the
two payloads agree for one room), and the Live Activity content-state. The API emits no
participant colors, but its share card works them out with the same call. For a crew the API
chooses each person's slot with the same rule, and every caller above passes each member's
kept slot (rule 7) and `games.crew_slots` as the colours given first (rule 8).

The API writes the slots (`apps/api/src/games/colours.ts`) and is their only writer; the session
reads them with the member list it already loads. Colors carry no board content (INV-6 untouched).

## Cost

A user's color is stable within a room but no longer guaranteed identical across rooms: a
member bumped in a colliding room reads differently there than in their others. Accepted;
the colour a person chose follows them to their next room where it is free (rule 7). The wire bytes for a bumped member no longer equal
the bare hash, so the wire is authoritative and a client hash fallback is only for
malformed wire strings, which is how every client already behaves.

## Rejected

- Changing the client bucketing contract: three clients plus a frozen vector churn for a
  problem the server can fix alone.
- Stored per-room color assignments, until people could choose (D40 reverses this). With a
  recompute on every read, one person's choice would have repainted the others, in finished
  rooms too.
- Hue-rotating or widening the palette: the 12-slot roster is a ratified cross-client
  contract; touching it reopens web, iOS, and push at once.
