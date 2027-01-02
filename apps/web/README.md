---
status: descriptive
verified: 8eced56
---

# apps/web

The Vite + React SPA, deployed through the live pipeline. Live mode (`LiveApp.tsx`,
`/game/<id>`) runs the real `GameStore` over a real WebSocket to `apps/session`
(`src/net/wsTransport.ts`, `connect.ts`), with grid input driven entirely by
`@crossy/engine`'s navigation ops per the desktop interaction spec. Around the board
sit the account and gameplay surfaces: identity and auth (`src/identity/`, Supabase and
mock adapters), the display-name and profile flows (`src/profile/`) over `authedFetch`,
live reactions (`src/reactions/`), the check-vote ceremony (`src/ui/checkVote/`), the
finished room's share link (`src/share/`), and product analytics (`src/analytics/`, PostHog
behind a noop-by-default port). The same `GameStore`, grid, and engine navigation also
back a demo mode: a tiny in-memory session (`src/demo/fakeSession.ts`) stands in for
`apps/session` behind the store's transport port, so the demo boards and the taste-pass
strip exercise the exact code paths a live socket drives, with no server.

## Run it

```
pnpm install
pnpm --filter @crossy/web dev
```

Open the printed URL. Click any cell to focus the grid, then use the keyboard.

Other scripts: `pnpm --filter @crossy/web test` (the client-store vector suite plus
unit tests), `pnpm --filter @crossy/web build`, `pnpm --filter @crossy/web typecheck`.

## Taste pass (local M1 stack)

`pnpm dev:stack`, run from the repo root, stands up the real stack the product owner
plays for the M1 typing-feel taste pass: Testcontainers Postgres with migrations, the
api, the session service, and this Vite dev server (hot reload, not a build), on stable
ports. It seeds one demo game on a real 5x5 puzzle and prints two urls, one per
identity. Open each in its own tab. The token in the url is the player, so the two tabs
are two solvers already joined to one game (Ada the host, Grace the solver).

What to feel:

- **Typing latency.** Type in one tab and watch letters land in the other. Your own
  letters render instantly through the optimistic overlay (INV-10); the round trip you
  are judging is the teammate tab catching up.
- **Conflict flash.** Put both cursors on the same cell and type different letters. The
  overwritten cell flashes the writer's presence color and fades over 300 ms (Decision
  2.1d-1).
- **Cursor motion.** Your own cursor advances with filled-skip as you type and snaps on
  click, with no motion tween (Decision 2.1d-2).
- **Resync pill on a killed connection.** In one tab open devtools, go to the Network
  panel, and switch it to Offline (or set throttling to Offline). Type a few letters,
  then switch back to Online. The Reconnecting and Resyncing pill shows once the
  connection has stayed non-live past a 2 s grace (`RECONNECT_OVERLAY_GRACE_MS`,
  `src/hooks/useDelayedFlag.ts`), so a Railway edge recycle, which heals in about 200
  ms, never flashes chrome. The transport reconnects on its own and both boards
  reconcile from the snapshot (PROTOCOL sections 7 and 8).

Press Ctrl+C to stop: it drains the session (SIGTERM, so the write-behind flush runs)
then stops the containers. Tokens in the printed urls last one hour, so re-run for
fresh ones. Live teammate cursors are not broadcast in this wave, so a teammate shows
up through their landed letters and the conflict-flash color, not a moving cursor.

If a run is killed without draining (a dropped SSH session, a `kill -9`), its services
can survive holding the ports. The next `pnpm dev:stack` reaps its own leftovers on
startup before checking ports, so you rarely notice. To clean up without starting a
stack, run `pnpm dev:stack:reap`. Reaping only ever kills processes it confirms are this
repo's, never anything else on those ports.

## Layout

- `src/store/` - `GameStore`: sequenced cells, the INV-10 overlay, the three
  connection states (`live`, `resyncing`, `reconnecting`), snapshot reconciliation.
  Speaks wire types through an injected transport. Its specification is
  `vectors/v1/client-store/`; `client-store.vectors.test.ts` discovers and executes
  every case against the real store, decoding server stimuli through
  `@crossy/protocol`'s codec.
- `src/net/` - the WebSocket transport (`wsTransport.ts`): hello, heartbeat, codec
  decode, and the PROTOCOL section 7 reconnect backoff (0, 1, 2, 4, 8, 16, 30 s capped,
  full jitter, reset after a 30 s survival), unit-tested in `backoff.test.ts` and
  `wsTransport.test.ts`. Every socket close logs a greppable `crossy:` diagnostic line
  (code, reason, clean flag; Track D). `connect.ts` wires it into live mode;
  `authedFetch.ts` is the bearer-authenticated REST client the account surfaces call;
  `shareLink.ts` mints the completion share link over the same seam.
- `src/share/` - the Share card button: it mints the link, fetches the server's picture of
  the solve and sends it the first way the browser has.
- `src/ui/checkVote/` - the check-vote ceremony (PROTOCOL section 10): the
  hold-to-propose button, ballot chips, and board overlay over the store's vote state.
  `useRoomVote.ts` owns all of it; the room asks it only for `standing`, `marks` and `control`, and what gives
  way to a vote is decided in `src/ui/roomPlaces.ts`.
- `src/around/` - stepping back from the board to everyone round it, and your colour (PROTOCOL.md section
  12g). `useStepBack.tsx` says when, and hears the keys and a pinch (`pinch.ts`); `everyone.ts` is who stands
  there, somebody of the crew who has not come among them as an outline; `places.ts` is where everyone and
  every free colour stands, as numbers; `camera.ts` moves the board, them and the colours a frame at a time,
  straight onto the elements, and is nothing at all while the board is at its own size.
- `src/asks/` - asking one person about a clue (`design/solve/ASKING.md`, PROTOCOL.md section 12h).
  `useLiveAsks.tsx` is its one seam with the room: the menu of a held or right clicked square
  (`AskMenu.tsx`, the site's own `DropdownMenu`), the marks
  (`marks.ts`), the line when somebody asks and the faces after a call. The clue surfaces read
  `clueAsks.ts`, a context that is null outside a room being solved, and there they are as they were.
  `useHomeAsks.ts` and `HomeAsks.tsx` are home's card. See every state at `?demo=asks` in development
  (`src/demo/AsksLab.tsx` lists them); two of its tabs are two people in one room.
- `src/hooks/` - `useDelayedFlag`, the reconnect-grace engine: a flag that arms on true
  and only shows after the grace window, hiding at once on false.
- `src/input/` - the spec's keyboard map and pointer paths as pure transforms, every
  cursor move through the engine ops (`getNextCell`, `wordBounds`, `tabTarget`,
  `typingAdvance`, `backspaceTarget`).
- `src/demo/` - the fake session driving the store on the demo boards.
- `src/crews/` - crews (PROTOCOL.md section 12d): the table (`CrewTable.tsx`, drawn by `crews.css` in
  shares of its own width), a crew's page, the crews on home and in the sidebar, and the page behind
  a crew's link. `api.ts` alone knows a route or a status, `words.ts` alone makes a sentence out of
  names, and `desk.tsx` reads the crews once for every screen, or nothing at all for an account
  without the feature. Invitations are one read too: `invitationStore.ts` says when to ask and what an
  answer does at once, `placeInvitations` (`vectors/crews/placement.json`) says where each shows, and
  a screen only says where the person is (`useStandAt`): home, a finish, a board or anywhere else. `nearCrew.ts` finds the reader's crew that the people at a
  finish are, or nearly are (`vectors/crews/nearest.json`). `PuzzleRow.tsx` is the solved puzzle's own row there: the crews it can be
  added to (`vectors/crews/offered.json`), the one it is in, and the way out. `useRoomCrew.ts` keeps which crew has it. `scripts/linkPages.ts` gives the link's page its own head.
- `src/slop/` - Slop (PROTOCOL.md section 12e): asking for a puzzle, the waiting room, the page behind
  its link, and the card on home. `SlopPages.tsx` is the one door to its pages and `MakingCard.tsx` to its
  card, each loaded when opened, with `slop.css`. `waitStore.ts` asks for the waiting room every two
  seconds while the page can be seen, `waitScreen` (`packages/protocol`, `vectors/slop/wait.json`) says
  what to draw, `patterns.ts` plays the patterns tried, and `act.ts` says what the mascot does. When there
  is a game `arrival.ts` hands the room over in place (`LiveApp.tsx`). `lately.ts` remembers the waiting
  rooms this browser has been in, since no route says yet what a person has running.
- `src/grid/` - what every crossword board shares: the 36-unit square, path and hit-test
  maths, the corner rule, one pointer model, and a host with layers for a board built from
  them (`design/studio/GRID.md`). It imports the engine and no screen.
- `src/studio/` - the Studio (`/studio`), for making crosswords, as a chunk of its own that no
  solving screen imports. `contracts/` holds the types its folders share, `store/` the open
  puzzle, `storage/` what is kept on the device, `layout/` where panels go, `editor/` the frame,
  `home/` the list of puzzles. A panel is one entry in `panels/index.ts`; a command is one
  `StudioAction` in the registry. `parts/` is what every panel is made of: its head, a section's head,
  its foot and a field with its button. Their rows and choices are the app's (`src/components/ui/`).
- `src/studio/autofill/` - the one session that asks the filler anything about the open puzzle. A
  panel or a command reaches it as `services.autofill`, never the filler itself.
- `src/studio/actions/` and `src/studio/menu/` - every command, written once with its name, its keys
  and why it cannot run, and the places that show them: the menu on the grid, the bar beside a
  selected area, the toolbar, the command menu and the list of shortcuts.
- `src/studio/board/` - the Studio's grid, built on those layers. See it alone at
  `?demo=studio-grid` in development.
- `src/studio/motion/` - what the grid shows while autofill works: the first search, later fills,
  replay and "How autofill works", all drawn from the filler's trace. See it on recorded runs at
  `/src/studio/motion/lab/index.html` on the dev server; `src/studio/fill/recordRuns.ts` records
  them.
- `src/ui/`, `src/domain/` - the SVG grid (DESIGN section 10 constants), fake board
  fixtures, and derived numbering.

## Scripted taste tour

1. **Type a word.** On the `5x4 vector fixture`, click cell 0 and type. Letters
   place through the store (a pending overlay entry renders identically to a
   confirmed fill, Decision 2.1d-4; the fake session echoes after 150 ms) and the
   cursor advances with filled-skip, wrapping to the word's first empty cell at the
   end of an incomplete word.
2. **Feel the keyboard map.** Arrows move along the axis with block-skip and toggle
   it across. `Tab` and `Shift+Tab` jump clues symmetrically, landing on the first
   empty cell, never crossing axes. `Backspace` or `Delete` clears in place, or
   steps back across a block into the previous word when the cell is already empty.
   `Space` clears the current cell and advances exactly one cell within the word,
   clamping at the word end; it never toggles direction (Decision 2.1d-5, pinned by
   `vectors/v1/navigation/space-clear-advance.json`). `Enter` and `Escape` do
   nothing.
3. **Pointer paths.** Click another cell: the cursor moves, direction stays. Click
   the current cell: direction toggles. Click the clue-bar tag: jump to the clue's
   start, no first-empty scan.
4. **Conflict flash.** Put the cursor on a filled cell and press "Teammate
   scribble": the cell flips and flashes the writer's presence color, fading over
   300 ms ease-out (Decision 2.1d-1). Scribbling an empty cell fills it without a
   flash: the trigger is a change to a value you were rendering.
5. **Connection states.** "Lose an event" delivers a cellSet with a skipped seq:
   the store requests a sync and the "Resyncing..." pill shows until the snapshot
   lands. "Drop connection" shows "Reconnecting..." and then reconciles a fresh
   welcome; letters typed while down stay pending in the overlay and re-send on
   reconnect (PROTOCOL sections 7 and 8). Either pill renders only once the non-live
   state has held past the 2 s grace (`RECONNECT_OVERLAY_GRACE_MS`), so the demo's
   drop and resync gaps deliberately outlast it (`src/demo/fakeSession.ts`). The grid
   stays navigable throughout (Decision 2.1d-3).
6. **Terminal freeze.** "Complete game" emits `gameCompleted`. Typing, `Space`,
   `Backspace`, and `Delete` are refused locally and nothing reaches the wire;
   clicks, arrows, and `Tab` keep working so the frozen board stays explorable.
   "Reset board" starts over.
7. **Presence and themes.** The `15x15` board shows teammate cursors (direction
   arrow top-right, avatar bottom-right in the teammate's color, a count badge when
   two share a cell) per DESIGN section 10's bottom-right rule. The Theme toggle
   flips light/dark; both honor the SP6 color roles.

## Live mode and demo mode

Live mode (`LiveApp.tsx`) is the real product: the `GameStore` speaks the wire codec
over `src/net`'s WebSocket transport against a real `apps/session`, authenticated
identities join real games, and the board only ever renders from the WS store (INV-6).
Everything the store and input model do is pinned by vectors: the store and its
reconciliation by the client-store vectors, the input model by the navigation vectors
through `@crossy/engine`, plus the wire codec and the backoff schedule.

Demo mode reuses that same store, grid, and input against `src/demo/fakeSession.ts`, an
in-memory session behind the transport port. The demo strip's buttons script it, so the
demo boards and participants are local fixtures, not a server. It exists to exercise and
show off the interaction model with no backend, and to drive the taste pass; the live
path shares its every code seam.

The Wave 1.1h playground's throwaway navigation module and its two A/B toggles are
gone: both decisions (symmetric Shift+Tab, backspace-across-blocks) are settled,
vectored, and implemented in `packages/engine` (ROADMAP "Playground
reconciliation").
