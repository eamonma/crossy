# Endgame rooms (synthetic)

Five invented rooms in the shapes the endgame's two routes send (`GET /games/{id}/keystrokes`
and `GET /games/{id}/picks`, PROTOCOL.md section 12), with each room's puzzle as a
`ClientPuzzle` and its roster. Synthetic only: invented names, repo puzzles, seeded play. No
real game, name or letter is here.

| File            | Room                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| `four.json`     | Four people, one sitting, a 9 minute silence, a rebus square           |
| `solo.json`     | One person, the 5 by 5 starter with real clues                         |
| `sittings.json` | Two people over two sittings, a day apart                              |
| `seven.json`    | Eight people, a 40 character name, seven picks of seven kinds          |
| `big.json`      | Eight people on a synthetic 21 by 21, 1,850 keystrokes, the worst case |

They are copied from the web's review fixtures (`apps/web/src/demo/endgameFixtures.ts`), so the
Android and web surfaces are reviewed on the same rooms. Their picks are hand-rolled there to give
the surface every value type to draw; they are not the picker and prove nothing about it.

The picks are picker version 2 (`ENDGAME.md` ruling 25, 2026-12-13): the opening is the first
keystroke that writes a letter, right or wrong, kind `first-letter`, one `opening.square` sentence
lighting its square. No first-word sentence. `FixtureOpeningTests` holds every room to it.

Readers:

- `:store` tests (`crossy.store.endgame.EndgameRooms`) parse them through the same strict readers
  the live routes use and play every frame of each room.
- The debug build's review lab (`apps/android/app/src/debug`) mounts the surface on them with no
  backend. Release builds do not carry them.

To regenerate after the web fixtures change: run a script under `tsx` from `apps/web` that imports
`endgameFixtures()` and writes, per room, `{ key, note, name, puzzle: { rows, cols, blocks,
circles, clues: { across, down } }, members: [{ userId, name, color }], keystrokes, picks: {
pickerVersion: 2, picks } }`, clue entries as `{ number, text, cellIndices }`, the opening's kind
as `first-letter`; then run `pnpm format`. The apps may not import each other, so the script is not kept in the repo.
