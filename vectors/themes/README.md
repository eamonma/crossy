---
status: normative
---

# vectors/themes

The looks a person can choose in Settings (Colours), each in the modes it offers, and the
floors every look meets. Appearance picks light or dark (System, the default, follows the
device). A person picks one theme for the day and one for the night, apart: the day theme
paints light mode and the night theme dark mode.

Each client owns its token source (owner ruling 2026-12-13: no generator across clients).
This family is the contract between them: every client is pinned to its column here by a
local test, and runs the same floors over every theme it carries.

## What a theme may change

Only the paper: the grounds and surfaces, the board's squares, blocks, lattice, numbers,
check coat and pencil, your word and the crossing tints, and the room-card silhouette.
Never ink, any gold, the functional hues, the player colours, Crosstopher, the app icon or
the Live Activity. People stay the loudest colour on screen: `people.*` in `floors.json`
measures that.

## themes.json

- `clients`: `web`, and `native` (iOS and Android, which mirror each other).
- `roles`: every role named once, as `section.role`, with what it is and the token or
  property that carries it on each client. A role with no entry for a client is one that
  client does not paint from a theme: native paints your word and the crossing in your own
  colour, so `tints.*` is web only, as are `ground.fill` and `ground.feature`.
- `themes`: by `id`, each with `name` (its copy key in `copy/settings.yaml`, always
  `settings.appearance.<id>`), and a block for each mode it offers.
- `modes`: the modes a theme offers, `light`, `dark` or both. Absent means both. A theme
  holds a `light` or `dark` block exactly when it offers that mode, and a client lists it
  only in the matching picker: OLED is `["dark"]`, a night theme only. Studio offers both:
  it is every picker's default and the baseline the `Kept` floors measure against.
- `hidden`: `true` for a theme a client carries but lists only on a device that has
  unlocked hidden themes, a per-device flag stored beside the theme choice and off by
  default. A stored hidden theme still paints. Absent means listed. Every floor holds for a
  hidden theme as for any other.
- Each mode holds one block per client,
  `{ ground, board, tints?, silhouette }`, carrying exactly that client's roles. Values are sRGB `#RRGGBB`, compared
  case-insensitively.

Web and native carry their own values: their Studio grounds were tuned apart (DESIGN.md:
the web is not a visual spec for other platforms), and a theme follows each client's own
lightness steps. Studio's dark board is the one Moonlight board everywhere.

## floors.json

Each floor has an `id`, a `metric`, operands `a` and `b` (one name or a list; the floor
holds for every pair), bounds, and `on`: the clients it binds and the modes it binds them
in. A name is a role (`board.square`, read from the theme) or an operand (`$ink`, a value
no theme moves, supplied by the client from its own source):

| Operand    | Web                                    | Native                                     |
| ---------- | -------------------------------------- | ------------------------------------------ |
| `$ink`     | `--color-text`                         | `GroundTokens.ink`                         |
| `$roster`  | the twelve roster colours, this mode   | the same                                   |
| `$coat`    | a roster colour at `--teammate-coat`   | a roster colour at the tint teammate alpha |
| `$cursor`  | `--cell-current`, the gold square      | none                                       |
| `$primary` | `--color-solid`, `--color-solid-hover` | the analysis gold                          |

Metrics. Colours are 8-bit sRGB; a coat composites in sRGB and rounds each channel, the way
an opacity coat lands on screen.

- `contrast`: the WCAG 2.x ratio of `a` and `b` is at least `min`, and at most `max` when
  given.
- `chroma`: the OKLCH chroma of `a` is below `max`.
- `louder`: the OKLCH chroma of `a` is above that of `b`.
- `distanceKept`: the OKLab distance from `a` to `b` is at least `min` times the same
  distance in Studio, same mode. For `$coat`, the coat is laid over `b` in each theme.
- `contrastKept`: the WCAG ratio of `a` and `b` is at least `min` times Studio's, and
  wherever Studio's clears `floor`, this one clears it too.

A runner runs each floor over every theme in the modes the floor names that the theme
offers. It fails on a metric, operand or role it does not know, and on a floor whose `on`
names it but which it does not run. Studio is the baseline the `Kept` metrics measure
against, so it is always present.

## Adding a theme

One entry per place, and a test on each client fails until every place has it:

1. **The vector.** A `themes` entry here: an `id`, a `name` copy key, `modes` if it offers
   one mode only, `hidden` if it is unlisted until unlocked, and a block for `web` and
   `native` in each mode it offers. Run the floors on the values before landing them.
2. **The copy.** One message in `copy/settings.yaml` under the `name` key,
   `platforms: [web, ios, android]`, then `pnpm copy:gen`.
3. **Web.** A `palette:` entry in `apps/web/TOKENS.md` (`pnpm --filter @crossy/web tokens`),
   and the id in `PALETTES` (`apps/web/src/ui/themeModel.ts`) with its copy key; the
   pre-paint script in `apps/web/index.html` lists the same ids.
4. **iOS.** One `Theme` entry in `apps/ios/Sources/CrossyDesign/Themes.swift`.
5. **Android.** One `Theme` entry in `apps/android/design/src/main/kotlin/crossy/design/Themes.kt`.

The day and night pickers list every theme a client carries that offers their mode and is
not hidden (or is, once unlocked), so nothing else moves.

## Who reads it

- Web: `apps/web/src/themeVector.test.ts` resolves each role through the generated token
  scopes (`scripts/ds-theme.ts` `scopeOf`) and runs every floor bound to `web`.
- iOS: `apps/ios/Tests/CrossyUITests/ThemeVectorTests.swift` (in CrossyUI's suite, where
  `GridGround`, the analysis gold and the mark coats live).
- Android: `apps/android/design/src/test/kotlin/crossy/design/ThemeVectorTests.kt` (in
  `:design`, which CI runs; the gold and the coat it measures live there).

Each native client also keeps platform-only theme tokens beside the vector's roles (iOS: the
Increase Contrast numbers, paper keys and the featured card face; Android: the room-card
face), held to its own existing contrast suites, which run over every theme.
