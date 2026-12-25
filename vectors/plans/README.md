---
status: normative
---

# vectors/plans

The sums of PROTOCOL.md section 12f. `packages/protocol/src/plans` runs every case and the API imports it.
Clients read the answers of `GET /me/usage` and port none of this. How many each plan has is in
`packages/protocol/src/plans/limits.ts` and in no vector: a case brings its own number.

Times are ISO 8601, UTC. A key left out of a `then` stands for null.

## count.json

`given`: `count` and `hours`, the limit; `uses`, when each thing that counts was used, in any order;
`since`, when the plan began, or null; `now`.

`then`: `left`; `startedAt`, the first use in the window that is open; `resetsAt`, when that window ends;
`lastUsedAt`, the last use in it.

- A window opens with a use and closes `hours` after it. Everything used in it counts until it closes,
  and then nothing in it does.
- The next window opens with the next use, however long after.
- A use from before `since` is not in any window. One at `since` is.

## follow.json

`given`: `kept`, the plan the account is on by our own rows, or null when there is no row; `flag`, whether
the flag `deluxe` is on for it, or null when nobody answered; `now`.

`then`: the plan as it is after, `{plan, source, since, cardClosed}`.

- An account with no row is on Regular, and has been since it was made.
- No answer changes nothing.
- An answer that agrees with the plan changes nothing. One that does not starts the other plan `now`,
  and the card for it has not been closed.
