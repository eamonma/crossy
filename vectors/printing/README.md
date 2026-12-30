---
status: normative
---

# Printing vectors

Where a room says its puzzle came from, and who is offered Print (PROTOCOL.md section 12, "Where the puzzle
came from, and who may print it"). Precedence when sources disagree: these vectors, then PROTOCOL.md, then
any implementation.

A top-level family outside `v1/`, since nothing of it is on the socket. `packages/protocol/src/printing.ts`
runs every case; the API says the one half and the web asks the other.

## from.json

`given` is the `puzzles` row of the room's puzzle and who reads the room: `source`, as the row has it or
null; `publisher`, the document's own name for its publisher, or null; `addedBy`, the account that added the
puzzle, or null; `reader`.

`then` is `puzzleFrom`, exactly what `GET /games/{id}` says, and `offersPrint`, whether a client offers
Print to this reader.
