---
status: normative
---

# vectors/settings

The Solving page, once for every client: which settings it carries, what kind each is, its
default, the section it sits in and its place there, the copy it reads, and which clients
carry it. The page's look is each client's own (DESIGN.md: the web is not a visual spec for
the native apps); what it holds and in what order is this file.

Each client keeps its own registry (owner ruling 2026-12-19: no generator across clients).
A registry has one entry per setting, binding the manifest's `id` to the client's stored key
and its navigation pref, and the client renders its Solving page from that registry. A local
test pins every registry to this manifest.

## solving.json

- `page`: `title` and `footer`, copy keys. The footer closes the last section.
- `groups`: the page's sections, in page order. Each has an `id`, a `title` copy key, a
  `demo` (or `null`), and `platforms`, the clients that draw it. A demo leads its section, above the settings:
  - `route`: the CROSS trace, typed through the engine's `typingAdvance`.
  - `clueHop`: the cursor hopping clue to clue on three stacked clues, the middle one full,
    through the engine's `tabTarget` and `backspaceTarget`.
  - `swipePad`: the swipe test pad, judged by the real classifier (touch clients only).
  - `makeRoom`: the small picture of the board making room, drawn from `makeRoom.json`.
- `settings`: in page order. Each has:
  - `id`: the name every registry uses for it.
  - `kind`: `switch` (on or off) or `choice` (one of `options`).
  - `options` (choice only): each a `value` and a `label` copy key, in the order the control
    lists them.
  - `default`: a boolean for a switch, an option `value` for a choice. Where clients
    differ it is an object keyed by every client in `platforms`; web's entry may be
    `{ "coarsePointer", "finePointer" }`, resolved from the primary pointer.
  - `group` and `order`: its section, and its place there counting from 1.
  - `copy`: `title`. A switch whose title is not enough by itself has `on` and `off` too, one line
    under the title that follows the value. A title that says it needs no line
    (`docs/design/copy-catalog.md`, "When to have a line at all").
  - `platforms`: the clients that carry it, a subset of its group's.

Defaults are the client's, not the engine's: the engine's are in `vectors/README.md`
(`when.prefs`). Stored keys are never in this file and never change once shipped, so a
choice a person made survives.

## makeRoom.json

The picture over "Make room for cross-references", as facts every client draws in its own paint. What it is
for and how it may be drawn: `design/settings/UX.md`, "Board". Squares count from 0, row by row.

- `grid`, `you` (your square), `before` (where you are before you land on the clue), `clue` (the words over
  the grid), `named` (the word the clue names, and its number), `friends` (roster colours by name).
- `friendsLeft`: the strength friends keep when the switch is on. `legs`: milliseconds, each way.
- `replay`: what is shown from each moment, in milliseconds. A step with `"only": "on"` plays only while the
  switch is on, and moves by that leg. `rest`: the finished picture for each value.

## deleteAccount.json

What the dialog before an account is deleted says to whom. A part is a whole sentence or two under
`settings.account.deleteConfirm` in `copy/settings.yaml`, and the body is the parts of `says`, in that order,
with a space between them.

- `features`: what `GET /me` names for the account (PROTOCOL.md section 12, "Features"). `null` while it has not
  answered: then the dialog says everything, since it may not say less than what is deleted.
- `says`: `identity`, `games` and `rest` are always there. `studio`, `slop` and `crews` are there for whoever has
  the feature, and for nobody else, who may never have heard of them. A feature can be missing for an account that
  has something of its kind: its flag was turned off, or could not be read in time. `rest` is for them. It says
  that everything else is deleted and names no feature, and `games` says what stays.

## Adding a setting

One entry per place; a test fails until every place has it.

1. **The rule.** If it steers the cursor: a `NavigationPrefs` field with its engine
   default in `packages/engine/src/navigation.ts`, cases in `vectors/v1/navigation/` (the
   `when.prefs` table in `vectors/README.md` names the key), watched failing on each
   client's runner, then the engine and the Swift and Kotlin ports.
2. **The copy.** `title` (and the option labels) in `copy/settings.yaml`
   under `settings.solving.*`, on every platform that carries it, then `pnpm copy:gen`.
3. **The manifest.** An entry in `settings` here, in page order, with the next `order` in
   its group. `packages/copy/src/settingsManifest.test.ts` checks the shape and that every
   copy key it names ships where it is drawn.
4. **Web.** An entry in `SOLVING_SETTINGS` in `apps/web/src/ui/settings/solvingRegistry.ts`:
   the stored key (`crossy:nav:*` in localStorage), how it reads and writes the pref, and its
   default. `solvingRegistry.test.ts` pins it to this file.
5. **iOS.** An entry in `SolvingSettingsRegistry.all`
   (`apps/ios/Sources/CrossyUI/SolvingSettingsRegistry.swift`) and its stored property in
   `NavigationSettingsStore`. `SolvingSettingsRegistryTests` pins it.
6. **Android.** An entry in `SolvingSettingsRegistry.all`
   (`apps/android/ui/src/main/kotlin/crossy/ui/SolvingSettingsRegistry.kt`, in `:ui` because
   the page renders it) and its field in `SolvingPrefs` (`SettingsScreen.kt`); the store
   loads and saves through the registry, so it needs no change. `SolvingSettingsRegistryTests`
   (`:app`) pins it to this file and `SolvingSettingsRegistryCopyTests` (`:ui`) its copy.

The pages render every registry entry in its group, so nothing else moves. A setting whose
demo should replay when it changes says so in its registry entry.

## Who reads it

- Web: `apps/web/src/ui/settings/solvingRegistry.test.ts`.
- iOS: `apps/ios/Tests/CrossyUITests/SolvingSettingsRegistryTests.swift`.
- Android: `apps/android/app/src/test/kotlin/crossy/app/SolvingSettingsRegistryTests.kt`, and
  `apps/android/ui/src/test/kotlin/crossy/ui/SolvingSettingsRegistryCopyTests.kt` for the copy.
- The catalog: `packages/copy/src/settingsManifest.test.ts`.
- `deleteAccount.json`: `deleteAccountBody.test.ts` beside the web's registry test, and `DeleteAccountBodyTests`
  in `CrossyUITests` and in Android's `:ui`.

Each test fails on a missing, extra or misordered setting, a wrong group, kind, option list,
copy key or default.
