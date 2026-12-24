---
status: normative
verified: 21b3c0a
---

# The copy catalog

Status: ADOPTING (owner direction 2026-12-06: "let's proceed"). The catalog, the generator,
the drift check and the per-platform proofs exist; Settings, arrival, shell, the lobby (rooms,
join, create, puzzles), the room (room, solve, check, party) and the completion moment and
post-game (completion, analysis, titles, share) read the catalog on web, iOS and Android, and the
share card's words come from it on web and the server; the browser extension reads it whole
(browserExtension, pill); the pages and the alert the servers render for a person read the server
table (share and invite links, the Live Activity completion alert); and what the operating systems
and browsers show on the product's behalf reads it too (the Live Activity, the apps' names and
camera prompt, the web pages' heads). Every other surface still holds its own literals. Precedence: `vectors/` >
`copy/` > any implementation. A surface's `design/<surface>/UX.md` owns structure and behavior,
not wording.

## 1. The decision

User-facing copy exists in one place: `copy/<surface>.yaml`. Each platform's native string
resources and typed accessors are generated from it and committed. A platform difference is an
explicit override on a shared key, with a written reason. Interface only: puzzles stay English
and the key deck stays A to Z.

The owner's three points, and how this answers each:

1. "It should match." One key per concept; every platform reads the same text unless an
   override says why not. The drift check fails CI when an output strays from the catalog.
2. "The copy is slop anyway." Nothing preserves today's wording string by string. Settings
   moved over as the Settings redesign worded it; a voice pass is a later, separate change.
3. "A central repo for all the stuff, then marginal things for platform-specific copy." The
   catalog is the center; `overrides` and `platforms` are the margins.

This is `vectors/` applied to words: shared normative ground, every implementation held to it
mechanically.

## 2. Layout

| Path                                                                                                                      | What                                                         | Edited by |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------- |
| `copy/<surface>.yaml`                                                                                                     | the catalog, one file per surface                            | people    |
| `packages/copy/src/`                                                                                                      | parser, lint, emitters, drift check (TypeScript)             | people    |
| `packages/copy/generated/{web,studio,extension,server}.ts`                                                                | typed English tables, imported as `@crossy/copy/web` etc.    | generator |
| `apps/ios/Sources/CrossyCopy/Copy.swift`                                                                                  | Swift accessors (target `CrossyCopy`)                        | generator |
| `apps/ios/Sources/CrossyCopy/Resources/en.lproj/*`                                                                        | `<Surface>.strings`, plus `<Surface>.stringsdict` if plurals | generator |
| `apps/ios/Crossy/CrossyWidgets/Copy/WidgetCopy.swift`                                                                     | the widget extension's Swift accessors (`widgets`)           | generator |
| `apps/ios/Crossy/CrossyWidgets/Copy/Resources/en.lproj/*`                                                                 | the widget extension's tables                                | generator |
| `apps/ios/Crossy/CrossyWidgets/Copy/IslandLines.swift`                                                                    | which words the Live Activity shows for a content-state      | people    |
| `apps/android/ui/src/main/kotlin/crossy/ui/copy/Copy.kt`                                                                  | Kotlin accessors                                             | generator |
| `apps/android/ui/src/main/res/values/copy_<surface>.xml`                                                                  | Android string and plurals resources                         | generator |
| `apps/android/ui/src/main/kotlin/crossy/ui/copy/CopyRuntime.kt`                                                           | the Android resolver seam                                    | people    |
| `apps/extension/public/_locales/en/messages.json`                                                                         | what the browser reads from the extension's manifest         | generator |
| `apps/ios/Crossy/{Crossy,CrossyWidgets,Safari}/en.lproj/InfoPlist.strings`                                                | what iOS reads in place of each bundle's Info.plist          | generator |
| the block between `copy:begin` and `copy:end` in `apps/web/index.html` and `apps/web/public/{ios,auth-ext-callback}.html` | the page's title and its preview's words                     | generator |

A web page's head is the one output inside a file people own: the generator rewrites the lines
between the markers and nothing else, and the drift check fails if the block differs or the
markers are gone.

Commands: `pnpm copy:gen` writes every output (and deletes outputs of removed surfaces);
`pnpm copy:check` fails on a lint error, a stale or missing output, or an orphan.

Generated files are committed so the Xcode and Gradle builds stay node-free, the
`apps/ios/Crossy/SafariResources` precedent. `packages/copy/generated/` is in
`.prettierignore`; the generator owns its layout.

## 3. Entry shape

```yaml
surface: settings # must match the file name
platforms: [web, ios, android] # who ships this surface's keys by default
banned: # optional: words and phrases no text on this surface may use, each with the reason
  slot: Never visible or spoken. Name the position instead (Reaction 1).
  turns the page: Was false. Swipe sensitivity also governs switching direction.
messages:
  settings.solving.skipFilled.title: # plain
    text: Skip filled squares
    note: Switch. When on, typing skips squares that already hold a letter.

  settings.reactions.replaceHeading: # placeholder
    text: Replace {emoji}
    args: { emoji: string }
    note: Heading of the picker that replaces one reaction. emoji is the reaction being replaced.

  settings.profile.nameError.tooLong: # plural
    text: "Use {max, plural, one {# character} other {# characters}} or fewer."
    args: { max: number }
    note: Error when the name is too long. max is the length limit (40 today).

  settings.solving.footer: # override
    text: These settings apply to this device only.
    note: Footer of the Solving page. The settings are stored locally, not on the account.
    overrides:
      web:
        text: These settings apply to this browser only.
        why: Web stores them in one browser, and a browser is not a device.

  settings.solving.board.outline.heldBySystem: # single platform
    text: On because Increase Contrast is on in iOS Settings.
    platforms: [ios]
    note: Explanation under the outline switch when the iOS Increase Contrast setting forces it on.

  settings.account.delete: # opens a confirmation
    text: Delete account…
    opensConfirmation: true
    note: Button that opens a confirmation to delete the account.

  common.appName: # read by the system from a file the product ships
    text: Crossy
    manifest: true
    note: The product's name.
```

- **Key.** Dotted lower-camel segments, first segment the surface. The key is the accessor
  path on every platform (`Copy.settings.solving.footer`), the iOS string key, and, in snake
  case, the Android resource name (`settings_solving_footer`). A key is a message or a group,
  never both.
- **text.** English, in the message syntax below. Required.
- **note.** For the translator: where it appears, what each arg is, what must stay as is.
  Required, because a translator without context guesses.
- **args.** Name to `string` or `number`, in declaration order. The order is the positional
  index on every platform (`%1$@`, `%1$s`, `args.x`), so a translator can reorder words without
  breaking a call. Declaring args, rather than inferring them from the text, is what lets the
  lint catch a misspelled placeholder.
- **platforms.** Narrows the surface's list. A key restricted to iOS does not exist in the
  web table, so web code that names it fails to compile.
- **overrides.** Per-platform text with a required `why`. Same args; the accessor signature
  does not change across platforms.
- **opensConfirmation.** `true` on a row that opens a confirmation, the one place a text may
  end in "…". A mark beside the text it permits, rather than a list of keys at the top of the
  file, so the writer sees why the "…" is there and a renamed key cannot strand it. A row that
  opens the system share sheet (`room.share.send`, "Share…") carries it too: the sheet asks for
  a choice before anything is sent, which is what the "…" promises.
- **inProgress.** `true` on a text that names work under way ("Signing in…", "Saving…"), the
  other place a text may end in "…". An entry carries at most one of the two marks. Emitters
  ignore both.
- **manifest.** `true` on a text the operating system or browser reads from a file the product
  ships, never from code: the extension's manifest, an iOS bundle's Info.plist, the Android
  manifest. The entry says only that the system reads it; the generator decides the file per
  platform (§6, "What the system reads"). For the extension it is
  `apps/extension/public/_locales/en/messages.json` under its snake-case name
  (`common_app_name`), the note as its description, named in the manifest as
  `__MSG_common_app_name__`. The entry takes no args, since no such file has any to give.
- **banned** (surface level). Word or phrase to the reason, which the lint error repeats. A
  term matches at the start of a word in any case (ASCII folding), so `slot` also catches
  "Slots" but not "timeslot". Retired wording lives here with what made it wrong, so it
  cannot come back.

This is the proposed shape plus two additions: declared `args` (typed accessors and the
unknown-placeholder lint need them) and a surface-level `platforms` default (Appearance and
swipe sensitivity would otherwise repeat a list on every entry). `opensConfirmation` and
`banned` came later, when the Settings house rules moved into the lint (§5), `inProgress`
with arrival's progress labels (19.3), and `manifest` with the extension (§8), widened to every
system file with the iOS and Android metadata.

## 4. Message syntax

An ICU MessageFormat subset: `{name}`, `{name, plural, one {...} other {...}}`,
`{name, select, case {...} other {...}}`, and `#` for the count inside a plural branch. At most
one plural or select per message. `other` is required.

Left out, on purpose:

- **Formatting.** No `{n, number, ...}`, dates, durations or lists. A `number` arg is an integer
  rendered by the platform's own integer formatter with grouping (`Intl.NumberFormat`,
  `%lld` with the current locale, `%,d`), the meaning ICU gives `#`. Anything else (a
  duration, a relative time, a list, a percentage) is formatted by the platform and passed as a
  `string`, or kept out of the catalog. In Settings this touches the version footer (version
  and build arrive as strings) and nothing else: Settings has no durations, times or lists.
- **Exact-value branches** (`=0`). A zero state is its own key, which is better UX anyway.
  Android plurals cannot express them.
- **Apostrophe quoting.** An apostrophe is always literal. ICU tools treat `'{` and `'#` as
  quotes, so the lint rejects those two sequences and the catalog stays readable by any ICU
  tool.

The generator lifts a plural or select to the top of the message, so every branch is a whole
sentence: Android plurals and iOS stringsdict variants want that, and so do translators. A
select compiles to one native string per case (`key#case` on iOS, `name__case` on Android).

## 5. Lint

The generator writes nothing while any rule fails. Each rule has a failing fixture in
`packages/copy/src/catalog.test.ts`.

| Rule                                         | Fails when                                                                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing-note`                               | a message has no note, or a blank one                                                                                                          |
| `override-without-why`                       | an override has no `why`                                                                                                                       |
| `too-many-plurals`                           | a text (base or override) has more than one plural or select                                                                                   |
| `unknown-placeholder`                        | a text uses an arg the entry does not declare                                                                                                  |
| `unused-arg`                                 | the base text never uses a declared arg                                                                                                        |
| `unknown-platform`                           | a platform outside web, extension, server, ios, android, widgets                                                                               |
| `platform-outside-surface`                   | an entry or override names a platform its surface or entry lacks                                                                               |
| `duplicate-key`                              | a key appears twice, in one file or across files                                                                                               |
| `identifier-collision`                       | two accessors, Android resource names or table files match after ASCII case folding (macOS disks are case-insensitive)                         |
| `leaf-and-group`                             | a key is a message and a prefix of another key                                                                                                 |
| `bad-key`                                    | a key or arg is not lower camel, or is a Swift or Kotlin keyword                                                                               |
| `key-outside-surface`                        | a key does not start with its file's surface                                                                                                   |
| `surface-file`                               | surface `x` is not in `copy/x.yaml`                                                                                                            |
| `unknown-field`                              | a misspelled field (`ovverrides`), so nothing is silently dropped                                                                              |
| `not-a-string`                               | YAML read a value as a boolean or number (`text: true`)                                                                                        |
| `bad-arg-type`                               | an arg type other than `string` or `number`                                                                                                    |
| `plural-needs-number`, `select-needs-string` | a selector of the wrong type                                                                                                                   |
| `missing-other`, `bad-branch`                | no `other`, or a plural branch that is not a CLDR category                                                                                     |
| `syntax`                                     | a malformed message                                                                                                                            |
| `apostrophe`, `whitespace`                   | `'{` or `'#`; leading, trailing or doubled spaces (aapt2 collapses them)                                                                       |
| `inline-comment`                             | a comment follows a value on its line; in an unquoted value YAML reads ` #` as a comment and silently drops the rest                           |
| `manifest`                                   | `manifest` is not `true` or marks an entry with args; a key an iOS Info.plist binds is unmarked or not iOS; a marked iOS entry no bundle binds |
| `em-dash`                                    | a text holds an em dash, or a spaced en dash standing in for one (an unspaced range, `3–40`, is fine)                                          |
| `exclamation`                                | a `!` follows a word, an arg or punctuation (a bare `!` that names a key, as web's reactions line does, is fine)                               |
| `loose-it`                                   | a sentence opens with "It" or "It's"; name the thing                                                                                           |
| `label-it`                                   | a text with no full stop, such as a button, ends in "it" or "them"; name the thing                                                             |
| `three-dots`                                 | a text holds `...`; write "…" and mark the entry                                                                                               |
| `ellipsis`                                   | a "…" anywhere but the end of a text, on an entry with neither mark, or an entry with both                                                     |
| `banned-term`                                | a text uses a term from its surface's `banned` list, or a banned term has no reason                                                            |

The last seven are the house rules. They read literal text only, base and every override, with
the plural or select lifted so each branch is a whole sentence: never a note, a `why`, an arg
name, ICU syntax or a branch key. Unchecked, because no mechanical test is reliable: sentence
case (proper nouns and key names like Backspace defeat a heuristic), the solver's vocabulary
beyond what `banned` names, and the scope noun ("this device", "this browser" on web), which
lives in overrides with their reasons. An unmarked "Saving…" fails `ellipsis`. The lint allows a
progress label; whether a surface uses one is a design choice the lint does not make. Settings'
house rule is stricter (a spinner on an unchanged label, never a progress label), and Settings
keeps it by having no `inProgress` entry.

**Name the thing.** "It", "its" and "them" stay only when what they stand for is named earlier in
the same sentence and nothing else in the sentence could be meant. "Fill an entry to write its clue"
is fine. "Type the code, or turn it on in Settings" is not: the camera was in the sentence before.
Repeat the noun, or join the two sentences so no pronoun is needed. A button is read alone, so its
own words name the thing: "Check puzzle", never "Check it". The lint catches a sentence that opens
with "It" and a label that ends in "it" or "them". The rest is for whoever writes and reviews.

### When to have a line at all

Before a line is worded: open the screen it is on, and take the line away. **Does the person now not
know something they need, at that moment?** If they still know, there is no line. A line on somebody's
first visit is judged for them.

Two of the owner's examples. A tip on a button named More: "Every command for this. A right click on
the grid opens the same menu." Pressing More shows the menu, and a second way to open the menu is
nothing anyone needs in order to use the first. And beside Start a puzzle, on a crew's page: "4 people.
Anyone in the crew can start a puzzle."

- **No line for** what the control says or shows when pressed, a second way to do the same thing, a
  heading said again, a tip that repeats its button, reassurance, or how Crossy works inside.
- **A line for** what went wrong and what to do next, what is about to be lost, replaced or made
  public, what other people will get or see, where work is saved when that is not the account, why
  something is refused, and a rule the screen does not show and that would surprise.
- **A line that explains a control means the control is unclear.** Fix the control: a better label
  (Private notes), a count on the button, an example in the field.
- **What is seen and what is spoken are two questions.** A control always has a name, even where the
  eye needs none.

## 6. Platforms, and what I tried

### Web, extension and servers

One module per platform (`@crossy/copy/web`, `/extension`, `/server`), so a platform's
overrides and restrictions are applied at generation and its type is exact. Strings are
properties; parameterized messages are functions of one named-args object
(`Copy.settings.reactions.replaceHeading({ emoji })`), which mirrors Swift labels and Kotlin
named args and survives an arg reorder. No runtime library: the module builds
`Intl.PluralRules` and `Intl.NumberFormat` only if it needs them. Each surface is its own export
and `Copy` gathers them, so `Copy.settings.title` reads the same everywhere while a bundler drops
the surfaces a script never reads; the helpers are marked pure for the same reason. The extension
imports its table as a namespace (`import * as Copy from "@crossy/copy/extension"`), which esbuild
shakes per export, so a content script injected into a publisher's page carries only the words
it shows (§8). The extension's table carries no doc comments: its bundles are not minified and
esbuild keeps every comment inside an object literal, so the notes would ride into the page. The
notes live in `copy/*.yaml`, and `as const` still shows a plain string's English on hover. Proof:
`apps/web/src/copyCatalog.test.ts`, including a `@ts-expect-error` on an iOS-only key that
`pnpm typecheck` enforces. The names avoid the case trap: nothing new sits beside
`apps/web/src/ui/settings/copy.ts`.

**The Studio's table.** The web has a second table, `@crossy/copy/studio`, for the surfaces of the
crossword maker: `studio`, and any whose name is `studio` and a capital (`studioClues`). `Copy` is
one object, which a bundler keeps whole, so in the web's table the Studio's words would reach
everyone who only solves. The name decides, so a new Studio surface cannot land in the wrong table
by omission (`isStudioSurface`, `packages/copy/src/generate.ts`). Its `Copy` reads the same way,
its text takes the web's overrides and typography, and Studio code imports both tables where it
shares a word (`solve.clueName`). dependency-cruiser fails an import of it from outside
`apps/web/src/studio`.

**Web typography.** The web's two tables and the web pages' heads set every apostrophe in the catalog's
own words as the typographic one (’, U+2019), as a printed page would (`emit/typography.ts`). The
catalog keeps the plain `'`: it is what a person types, and it reads the same to every tool and
platform, so iOS, Android, the extension and the servers are untouched. An argument is the
caller's data and is never retyped. Proof: `generate.test.ts` and `apps/web/src/copyCatalog.test.ts`,
which walks every string the web table can produce.

The extension may import `packages/protocol` and its own copy table, `@crossy/copy/extension`,
and nothing else from the workspace (`.dependency-cruiser.cjs`). The table imports nothing
(`copy-tables-are-standalone`), so the rule's purpose (no puzzle translation logic in the client)
is unaffected by wording.

### iOS

Tried first: a String Catalog (`.xcstrings`) in a package target, with a plural variation.
Under `swift test` on this machine's default build system (Swift Build, Swift 6.4) it compiled
to `.strings` and `.stringsdict` and all three kinds resolved. Under
`swift test --build-system native` the catalog was copied into the bundle raw and every lookup
returned its key. A mechanism that depends on which SwiftPM build system a toolchain defaults
to is not one the host tests can lean on.

Chosen: `en.lproj/<Surface>.strings` and `<Surface>.stringsdict` in a `CrossyCopy` target
(`defaultLocalization: "en"`, `resources: [.process("Resources")]`), read with
`NSLocalizedString(key, tableName:, bundle: .module)` and `String(format:locale:arguments:)`.
Verified: plain, placeholder, plural (1, 2, 40, and 1,000 in the spike), select, mixed
positional args with a plural, and literal `%` under both build systems; `xcodebuild test` of
`Crossy-Package` on macOS; the Crossy scheme's simulator build embeds
`Crossy_CrossyCopy.bundle/en.lproj` with both tables. `CrossyUI` depends on `CrossyCopy`; the
Xcode project did not change. Existing tests that pin English stay possible: the host resolves
`en`. Once translations land, a test that pins English should read through an `en` bundle so a
Mac set to another language still passes.

### The iOS widget extension

The Live Activity, the Dynamic Island and the lock screen are drawn by `CrossyWidgets`, an app
extension with its own bundle. It links one package product, `CrossyProtocol`, so it cannot
import `CrossyCopy`, and linking it would be a project file edit (a package product dependency
on the target). So the widget extension is its own platform, `widgets`, and the generator writes
it a self-contained copy: `WidgetCopy.swift` (internal accessors with the same paths,
`Copy.completion.solved(company:)`) and `<Surface>.strings` under
`apps/ios/Crossy/CrossyWidgets/Copy/`. That folder sits inside the `CrossyWidgets`
file-system-synchronized group, which syncs into the widget target alone (`Shared/` syncs into
the app too), so Xcode compiles the Swift and copies the tables into the `.appex` with no project
edit. The accessors read `Bundle(for:)` a class in the same file, which is the `.appex`, never the
app. A key reaches the extension only if its `platforms` names `widgets`; an Android widget would
read `android`, since it ships in the app's own resources.

Proof: the `CrossyWidgetCopy` SwiftPM target (Package.swift) compiles the same folder, where the
accessors read `Bundle.module` (`#if SWIFT_PACKAGE`), and `CrossyWidgetCopyTests` holds every
`vectors/live-activity` content-state, the empty decode floor and every count a 25 by 25 grid can
reach to the words the widget rendered before it read the catalog. The Crossy scheme's simulator
build puts `en.lproj/LiveActivity.strings` and `en.lproj/Completion.strings` in
`CrossyWidgets.appex`, and a lookup through that bundle resolves (`34 of 78`, `Solved together`)
where the same lookup through the app's main bundle returns the key. `CopyRatchetTests` scans the
widget's view file and `IslandLines.swift`.

### Android

The facts: `:ui` and `:app` are Android modules whose unit tests are plain JUnit 5 with no
Robolectric; copy lives in Kotlin objects (`ArrivalCopy.kt`) pinned by those tests; the JVM
android.jar has no working `Resources`. `android.yml` runs only the six pure-JVM modules, not
`:ui` or `:app`.

The choice was (a) native resources with accessors that need a `Resources` or are
`@Composable`, or (b) something that keeps plain JVM tests. The answer is native resources
with a seam:

- `values/copy_<surface>.xml` generated into `:ui`, so the OS does locale fallback, per-app
  language, CLDR plurals, pseudo-locales and lint.
- `Copy.kt` accessors return `String` (`Copy.settings.solving.footer`), reading through
  `CopyRuntime`, which `MainActivity.onCreate` installs over the application's `Resources`.
  Models, views and tests call the same accessor iOS and web call.
- JVM tests install `EnglishCopy` (test source set): it maps R ids to names by reflection,
  reads the generated XML, undoes aapt2's escapes and formats with `java.util.Formatter`, the
  way `Resources.getString(id, args)` does. English plural rule only.

Evidence: `CopyCatalogTests` in `:ui:testDebugUnitTest`; the linked `app-prod-debug.apk` holds
all 100 strings and the plurals (`aapt2 dump resources`). A throwaway Robolectric 4.16 test
(JUnit 4 through the vintage engine, SDK 36) compared `EnglishCopy` with real `Resources` for
every one of the 101 generated resources, plurals at 1, 2, 40 and 1,000, and read the
accessors through `CopyRuntime.install(context)`: all equal. It cost four test dependencies,
`isIncludeAndroidResources` and a 112 MB android-all download into `~/.m2`; the test took about
a second and the Gradle run 18 s. It was removed; adopting it is the owner's call.

The trade of a process-wide resolver: one install before the first read (a Compose preview
installs from `LocalContext`), and text read once is not refreshed on a configuration change
the activity survives. The manifest declares no `configChanges`, so a locale change recreates
the activity and every read is fresh.

Rejected: accessors taking `Resources`, or returning a resource-id descriptor resolved in
Compose. Either changes the type of every model that produces text today and splits the call
shape from iOS and web, for a resolution the seam already gives. Rejected: Kotlin tables in
place of resources, which would forfeit per-app language, pseudo-locales and the OS's locale
fallback.

### What the system reads

Some text no app code can set: the operating system or browser reads it from a file the product
ships. Each such entry is marked `manifest: true` (§3), and the generator writes it where that
system looks:

| Platform  | File                                                               | Keys                                                               |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| extension | `apps/extension/public/_locales/en/messages.json`                  | every marked entry that ships to the extension, snake-case names   |
| ios       | `en.lproj/InfoPlist.strings` in the app, widget and Safari folders | the Info.plist keys bound in `packages/copy/src/emit/infoPlist.ts` |
| android   | none: the manifest names the generated `:ui` resource              | `android:label="@string/common_app_name"`                          |
| web       | the block between the markers in each static page's head           | the tags bound in `packages/copy/src/emit/html.ts`                 |

**iOS.** The Info.plist keys (`CFBundleDisplayName`, `NSCameraUsageDescription`) are the
system's names, not copy, so the binding of key to catalog entry is a table in the emitter. Each
file lands in `en.lproj/` inside the target's file-system-synchronized folder (`Crossy/`,
`CrossyWidgets/`, `Safari/`; never `Shared/`, which syncs into two bundles), so Xcode copies it
into the right bundle with no project edit. At runtime iOS reads `InfoPlist.strings` over the
Info.plist value for the person's language, falling back to `en`, the bundles' only
localization. The values the build settings set (`INFOPLIST_KEY_CFBundleDisplayName`,
`INFOPLIST_KEY_NSCameraUsageDescription`) stay as the development-language base: they are what
a tool that reads the raw Info.plist sees, and they are the floor if a strings file ever goes
missing. Keep them equal to the catalog by hand; they live in the project file, which the
generator does not write. The app sets no display name in its build settings, so its
`CFBundleName` is bound too. `bindingDiagnostics` (in `pnpm copy:check` and the drift test) fails
when a bound key loses its mark or a marked iOS entry is bound nowhere, and
`systemFiles.test.ts` holds every binding to the committed catalog.

**Android.** `app_name` is gone: the manifest's `android:label` names `common_app_name`, which
the generator already writes into `:ui`'s `copy_common.xml`. Resource linking sees a library
module's resources, so `:app` needs no generated file of its own. `systemFiles.test.ts` holds
the manifest's `@string/` names to the marked entries that ship to Android. Android's camera
permission dialog takes no app text.

**Web.** A crawler, a link preview and a browser tab read the title, the description and the
Open Graph and Twitter tags from the served HTML, so no script may set them. The generator
writes them between `<!-- copy:begin … -->` and `<!-- copy:end -->` in `index.html`,
`public/ios.html` and `public/auth-ext-callback.html`, laid out the way Prettier prints them, so
`pnpm format` and the generator agree and `format:check` catches either drifting. The pages stay
plain files: `pnpm dev`, `vite build` (which copies `public/` verbatim), the Docker image and CI
need no new step, and crawlers see real text. Chosen over a Vite plugin filling placeholders at
build time, which cannot reach `public/` without moving those pages into Vite's HTML inputs, and
leaves the text a person reviews in a PR invisible. Structural tags (`og:type`, `og:url`, the
image's URL and size, `twitter:card`, `theme-color`) stay outside the block. The bindings fail
`pnpm copy:check` the way iOS's do, and `systemFiles.test.ts` holds every page to its markers.
There is no web app manifest today; one would be the same binding with a JSON emitter.

Proof: the simulator build's `Crossy.app`, `CrossyWidgets.appex` and `Safari.appex` each carry
`en.lproj/InfoPlist.strings`, and `Bundle.localizedInfoDictionary` over each resolves the
catalog's English; `aapt2 dump badging` of `app-prod-debug.apk` reads `application-label:'Crossy'`.

### Pseudo-locale

A developer tool for finding text that is not from the catalog and text that cannot grow,
before any translation exists. Nothing it produces is committed or shipped.

- **Web.** `pnpm --filter @crossy/web dev:pseudo` runs `pnpm copy:gen --pseudo`, which writes
  `packages/copy/generated/pseudo/web.ts` and `studio.ts` (gitignored, outside the drift check),
  then starts Vite with `CROSSY_COPY_PSEUDO=1`, which aliases `@crossy/copy/web` and
  `@crossy/copy/studio` to those tables. Every message is
  accented (ASCII letters only; digits, punctuation and emoji untouched), bracketed at both ends,
  and padded with plain words to about 35 percent longer, at least three characters for a short
  string, with every arg, `#`, plural, select and branch key kept exactly
  (`packages/copy/src/pseudo.ts`; `pseudo.test.ts` round-trips every message in the catalog).
  Plain English on screen is a literal; a missing bracket is a cut. `vite build` and the tests
  never read it.
- **iOS.** Built in, no project change: in Xcode, Product > Scheme > Edit Scheme > Run > Options >
  App Language, pick Accented Pseudolanguage, Double-Length Pseudolanguage, Bounded String
  Pseudolanguage or Right-to-Left Pseudolanguage, and run (keep the scheme edit local; Xcode
  writes it to the shared `Crossy.xcscheme`). From the command line, the same switches are launch
  arguments: `xcrun simctl launch booted <bundle id> -NSAccentuateLocalizedStrings YES`, or
  `-NSDoubleLocalizedStrings YES`, `-NSSurroundLocalizedStrings YES`, and
  `-AppleTextDirection YES -NSForceRightToLeftWritingDirection YES`. They act on every
  `NSLocalizedString` lookup in the launched process, so every `CrossyCopy` table is covered.
  The widget extension runs in a process the system launches, which the arguments do not reach,
  so the Live Activity keeps English; its words are short and `CrossyWidgetCopyTests` holds them.
- **Android.** The debug build type sets `isPseudoLocalesEnabled` (`apps/android/app/build.gradle.kts`),
  so a debug APK carries `en-XA` (accented, longer, bracketed) and `ar-XB` (right to left); a
  release APK does not. Turn on Developer options, then Settings > System > Languages > Add a
  language > English (XA) or Arabic (XB), and move it to the top (or set it as Crossy's app
  language). The locale change recreates the activity, so `CopyRuntime` reads afresh.

### Authoring format

YAML through `yaml` (dev-only, zero dependencies of its own, already in the lockfile): comments,
unquoted prose, notes that read like notes. Its typing hazard (`text: true`) is a lint rule.
Rejected: JSON (no comments, quote noise), TypeScript (not readable by translation tools),
TOML (a new dependency for no gain).

## 7. Drift and CI

- `packages/copy/src/drift.test.ts` runs in `pnpm test`, inside the required `checks` job:
  the committed catalog lints clean and every output is byte-identical to a fresh generation.
  Its fixtures prove the check fails on a hand-edited output, an unregenerated catalog change,
  a deleted output, an orphan and a lint error.
- Golden files (`packages/copy/src/__golden__/*.txt`) pin each emitter's whole output for a
  fixture with every entry kind and the escaping cases.
- iOS: `CrossyCopyTests` runs in `swift test` (ios.yml), and the app build compiles the target.
  A catalog edit regenerates files under `apps/ios/`, so the workflow's path filter fires.
- Android: `CopyCatalogTests`, the Settings logic tests and the Settings ratchet run in
  `:ui:testDebugUnitTest`, which no workflow runs today, so they hold locally only (an open
  gap). Adding `:ui:testDebugUnitTest :app:testProdDebugUnitTest` to android.yml is
  recommended.

## 8. The surfaces in the catalog

### Settings

`copy/settings.yaml`: 110 keys at first (99 since common took eleven, below), covering every
Settings string web, iOS and Android show
(visible and spoken), from the Settings redesign's copy doc (retired once all three platforms
read the catalog) and the inventory on `i18n/copy-inventory`. The file is now the only record
of Settings wording: its `banned` list keeps the redesign's truth fixes (strings retired
because they described behavior the code does not have) with what made each one wrong.
Where platforms differ, the difference is a deliberate variant, an override with a reason: the
scope noun (`this browser` on web), `Click` versus `Tap`, and how to send a reaction.
Structural changes, wording unchanged:

- The version footer is `Crossy {version} ({build})`, not a prebuilt `1.0 (12)`.
- The flicked swipe verdict is one message, `A quick flick, still counted. {verdict}`, not a
  prefix concatenated in code.
- The Account row's provider and the signed-in line are selects on the provider code.
- `Use 40 characters or fewer.` is a plural over `{max}`, so the limit comes from the
  protocol constant, not the sentence.
- The network and rate-limit errors are one key each (now `common.errors.*`), shared by the
  name, reactions and delete flows; the redesign already gave them one sentence.
- The route diagram's spoken description is six keyed sentences; web still joins them with a
  space (fine in the languages in view, wrong for Chinese or Japanese; the voice pass can make
  each route one message).

Left out: the REBUS legend on the Reactions page's keyboard slice (a key deck legend; it moves
with the solve surface), the sample word CROSS (puzzle content), and emoji.

### Common

`copy/common.yaml`, 29 keys: a concept more than one surface shows for the same reason. The app
name, Sign out, the Privacy and Terms links, the errors any action can meet (network, rate
limit, expired sign-in, guest account, unknown, and web's missing server), the display name's
prompt and errors, a grid's size, an unnamed room, being removed from a room, lists of names,
and how long ago something happened. They moved out of `settings`, a pure rename on all three platforms in
the PR that added arrival: onboarding needs the same name rules and errors Settings shows, the
sign-in screen the same legal links, the web account menu the same Sign out, and a key read
from another surface's file tells a translator the wrong place. A word that only happens to
match (Try again, Back, Cancel, Guest) stays with its surface, because a translator may need a
different word in a different place. The Settings tab and menu item read `settings.title`,
which names the place they open; it stays where it is.

### Arrival and shell (19.3)

`copy/arrival.yaml`, 56 keys: the sign-in screen (the landing on web), the other ways in, the
email code, the web email link page, the web guest path and the first-run name prompt.
`copy/shell.yaml`, 16 keys: the tab bar, the web sidebar, header and account menu, and generic
chrome labels. Each key in `shell.nav` names a place, so the tab or sidebar item and the title
of the screen it opens read the same key.

Unlike Settings, these moved with their wording reconciled, the owner's direction ("it should
match", "the copy is slop anyway"). Where platforms said one thing differently, one wording
won, chosen in order: true to what the code does, the Settings voice (plain, calm, sentence
case, no exclamation, no em dash), then the shorter. Accidents of capitalization or spacing
were unified. No string that already matched was rewritten; the voice pass is later. A key
restricted with `platforms` marks a place only some platforms have (the web guest path, the
Android browser failure), not a wording difference, and these two surfaces need no override.
Structural fixes:

- Web built `{verb} with {provider}` from fragments; `arrival.welcome.continueWith` is one
  select on the provider code (Apple, Discord, Hisbaan, email), read by every platform.
- Web's guest suffix `" (guest)"` is `{name} (guest)`.
- Numbers left the sentences: the email hint no longer says "eight-digit", the code field's
  spoken label is "Code", and the resend countdown takes `{seconds}`.
- Every "..." became "…" on an `inProgress` entry. The progress labels are web and Android
  only; iOS shows a spinner on an unchanged label. Whether arrival keeps them is a later
  behavior change, not a wording one.

Kept apart on purpose: the web landing's headline (one line beside Crosstopher, with no
counterpart on iOS or Android, whose one line is the tagline), the web email link page, and
web's finer email errors (expired, rate-limited) that the native flows do not distinguish.

The signed-out pages' Scene (2026-12-13, docs/design/brand.md) rewrote the web's arrival words:
the landing is one line, "Bring a crossword and a few friends.", with no eyebrow over it, no label
over the buttons and no line under it; the invite says "Sign in to join them" and mentions watching
as a guest only where the guest path is there (`join.invite.body`, `bodyGuest`); an invite link
with no code says plainly what it is (`bodyWithoutCode`); the email link page on a computer heads
"Finish on the other device", and on a phone "Almost there" (`arrival.confirm.app.title`).

### The lobby: rooms, join, create, puzzles (19.3)

Everything between signing in and being inside a room, in four files, reconciled the way
arrival was:

- `copy/rooms.yaml`, 28 keys (27 since `common` took the untitled room's name): the list of rooms a person is in. The Rooms screen on iOS and
  Android, the web home page and the sidebar's recent list, and the cards in them. The sidebar
  is the same list in another place, so it lives here, not in shell.
- `copy/join.yaml`, 23 keys (22 since `common` took being removed): getting into a room someone else made. Joining with a code or a
  QR code (iOS, Android), the web invite page and opening a room by its link, and the
  code-keyed sentences for why a join failed.
- `copy/create.yaml`, 34 keys: starting a game. The web new game page and its sign-in gate,
  Android's create screen, and the code-keyed sentences for a failed start. The puzzle
  library's New game buttons start a game too, so their failure line on iOS and Android reads
  these keys rather than a copy in puzzles.
- `copy/puzzles.yaml`, 23 keys: the library of uploads, each of which starts a game.

The code-keyed map every platform keeps (iOS and Android `ArrivalCopy.sentence(forCode:)`, the
web join error map) splits by concept: the sentences only a join can produce (`GAME_NOT_FOUND`,
`VALIDATION` of a code, and web's bad link and missing invite) are `join.error.*`; `DENIED`, the
host having removed the person, is `common.removedByHost`, since the room says it too (moved
from `join.error.denied` when the room was cataloged);
the ones any call can meet (network, `UNAUTHORIZED`, `FULL_ACCOUNT_REQUIRED`, the fallback) are
`common.errors.*`, because rooms, puzzles, create, arrival and Settings show them too. The map
stays a map on each platform; only its strings move. The two lexicon sentences
(`apps/ios/EXPERIENCE.md` §5: "That code doesn't match any room", "The host removed you from
this room") are kept verbatim; web adopts the second in place of its own.

**Room and game.** A room is the shared place: the Rooms list and its cards, a room's name, its
invite code and link, joining, opening, being removed. A game is the play a puzzle starts: New
game, starting a game from a puzzle, a game that failed to start, a guest who cannot start one.
When a line is about where people are, it says room; when it is about starting play, it says
game. So the field is Room name on every platform (web said Game name), web's lists and errors
say room (they said game), Android's create buttons and title say New game (they said Create
room and New room), and the web landing's heading is Start a game. `join.yaml` bans `game`, so
the lint holds the rule on the one surface where it never applies.

**Times.** Web is the only platform with relative times in the lobby: a room card's "active 2
days ago", the library's Uploaded column, and the sidebar's compact "3h". Each unit is its own
message with a number arg (`common.time.ago.*`, `rooms.sidebar.age.*`), and the platform keeps
choosing the unit, so the rounding and thresholds stay in code, unchanged (web rounds the long
form and floors the compact one). A locale-aware formatter (`Intl.RelativeTimeFormat`,
`RelativeDateTimeFormatter`, `DateUtils`) in place of these keys is a later decision, taken with
translations: it would change English wording ("yesterday", "1d") and needs a decision on how
compact the sidebar may read in other languages.

Structural fixes: a card's line (`3 players · active 2 days ago`) is one plural message with the
time as an arg, not fragments; the untitled fallback is `{cols} × {rows} crossword` on every
platform (`common.untitledRoom`, moved from `rooms.untitled` once the room's own title read it) (iOS and Android wrote rows by cols, web cols by rows with a date); the create preview's
byline is three messages, not a joined list; the rebus and grid limits are number args; the
native puzzle button's spoken label is one message, `New game: {title}`. A `·` that joins a
variable list of facts (author, size, features) stays a separator in code; one inside a fixed
line belongs to the message.

### The room: room, solve, check, party (19.3)

Everything inside a room while a game is played, in four files, reconciled the way the lobby
was. Spoken strings sit beside the visible strings of the thing they describe, not in an
accessibility file: a translator sees the clue bar's tag, its spoken name and its VoiceOver value
together.

- `copy/room.yaml`, 72 keys: the chrome and the people. The room bar, its clock and the
  connection, sharing and inviting, the roster and the host's powers (remove, end the game),
  watching and joining in, who is solving now, reactions, and how a room ends for a person.
  Reactions stay here (seven keys, too few for a surface, and they are a thing the room does).
- `copy/solve.yaml`, 37 keys: the clues and the keys. Direction words, clue labels visible and
  spoken, the clue bar and list, the iOS clue slot's VoiceOver value, the board's spoken labels,
  the deck's word keys and rebus entry. Its `banned` list holds the solver's words: square, not
  cell; never slot; direction, not axis.
- `copy/check.yaml`, 35 keys: the Check puzzle control, the solo confirmation, and the vote with
  every beat it announces. Its `banned` list holds U1's verbs-not-votes rule (`approve`,
  `reject`).
- `copy/party.yaml`, 7 keys, web only: the projector view a room's Share panel opens. It is one
  file on web and has its own words (progress, the QR card); what it shares with the room (who
  is solving now, the connection pill, clue tags, the board's label) it reads from `room` and
  `solve`.

No hardware keyboard key: the iOS responder reads key codes and offers no discoverability
titles, and no platform shows a shortcut hint in the room except web's reaction ring tooltip.

**Spoken lines are whole messages.** A spoken line is one message with args, so a translator can
order it as a sentence. A clue's spoken name is `solve.clueName` ("6 Across"), never spoken alone:
every line that speaks a word takes it as `{label}` (`solve.speech.clue`, `solve.speech.word`,
`solve.speech.wordAtSquare`). The iOS slot value, today built from a heading, the clue, a pattern
and a square in code, is two messages that differ only in the square. The pattern's pieces
(letters as typed, runs of empty squares as `blanks`, an opening run as `blanksFirst`, so no code
capitalizes a translated word) join with `common.list.series`. The vote's announcements are one
message per beat and role, the time pill's label a select over the connection holding the
time; nothing appends a full stop in code. The clue's own closing punctuation is the one rule
left in code: clue text is the puzzle's, not the catalog's.

**Lists of names** are three messages in `common`: `list.two` ("Ana and Ben"), `list.series`
("{first}, {rest}") and `list.last` ("{rest}, and {last}"). Code folds a longer list right to left
with `series` and ends it with `last`, the shape of CLDR's list patterns. A locale-aware list
formatter (`Intl.ListFormat`, `ListFormatter`, ICU4J) in place of these keys is a later decision,
taken with translations, like relative times.

**Rich text.** A sentence with a control or a styled span inside it (the vote's proposal, whose
name truncates on its own; web's guest line with its two sign-in buttons) is one message, never
fragments. Code formats it with a sentinel for the arg, splits once at the sentinel, and renders
the control or span between the halves.

**Fixed-width text** says so in its note: the clue tag (`12A`, one letter for the direction, in a
column measured for the puzzle's widest tag), the rebus key's legend (about six letters, shown in
capitals by styling), the vote's pill (`Checking…`, `3 to fix`), the share panel's Copy button,
and the clock pill's `Back in {seconds}s`. A text shown in capitals is written in sentence case
and capitalized by styling (`.textCase`, `uppercase()`, CSS).

**REBUS.** The rebus key's legend moved into the catalog (`solve.rebus.legend`): it is an
interface word naming an act, not one of the A to Z letters, and its width is the kind of
constraint a translator must see. The spoken key label (`solve.rebus.start`) and the entry's
placeholder are separate keys, since a translator may need a shorter legend than label. Since the redesign (`design/solve/REBUS.md`) the rebus keys reach the web too, the commit label
is Done, and the entry teaches the word once (`solve.rebus.hint`) rather than renaming it.

**What moved.** `rooms.untitled` became `common.untitledRoom` and `join.error.denied` became
`common.removedByHost`, pure renames on all three platforms: the room's title and the removed
notice are the same concepts as the lobby's card and join failure. `join.failed.title` ships on
iOS too, for the room that would not open (iOS printed a raw error code there).

Kept apart on purpose: web's Party mode surface; web's share panel (a link and a code with Copy
buttons) and the phones' share menu (Copy link, Share…, Show QR code), which differ in shape, not
wording; Android's spoken board cursor and clue list states and iOS's slot speech, direction key
and hints, which exist on one platform each. Left for later: demo rooms, clock digits and glyphs. The
completion moment and post-game followed in their own round (below).

### The completion moment and post-game: completion, analysis, titles, share (19.3)

Everything from the moment a game is solved, in four files, reconciled the way the room was.
Only what ships is here: the endgame is pinned for a rethink (`design/post-game/RETHINK.md`), so
the wording stays few and plain rather than polished.

- `copy/completion.yaml`, 7 keys: the moment and the completed room's own chrome. The solved
  line, web's badge, and the panel that holds clues and analysis side by side (its tab group,
  web's clue bar label, sheet title, board labels). The panel's tabs read `solve.clueList.title`
  and `analysis.title`, and the analysis door on iOS and Android reads `analysis.title`, since a
  key names a place and the tab, the door and the panel are that place. The sealed clock's spoken
  line is `room.clock.solved`, in `room.yaml` beside the clock's other two states, so a translator
  words the three together.
- `copy/analysis.yaml`, 28 keys: the panel. Its states, the headline numbers, the legend of who
  solved which squares, the momentum ribbon, and web's replay.
- `copy/titles.yaml`, 33 keys: the sixteen titles, each a label and a detail line (the marathoner
  has two). Its own file because the labels answer to a vector (below) and ship to the server.
- `copy/share.yaml`, 16 keys: the Share card button and its states, web's share link, and the
  words painted on the card.

`room.you` and `solve.clueList.title` widened from web to all three platforms: the legend and the
titles name the person You, and the Clues tab is the clue list.

**Who says what about people.** `analysis` and `titles` ban the words the post-game law forbids
(`fastest`, `slowest`, `rank`, `leaderboard`; ANALYSIS.md) and the dead unlock's verb (`unlock`;
TITLES.md "Titles count, they don't interpret"), each with its reason. Whether a line interprets
rather than counts is not mechanical; the notes say what each number is.

**Solo or together is a select.** `completion.solved` and `room.clock.solved` take `company`
(`solo` when one person solved, anything else for several): "Solved" or "Solved together",
"Solved in 12:58" or "Solved together in 12:58". The together form is the lexicon's word
(`apps/ios/EXPERIENCE.md`); the solo form is what `design/solve/ACCESSIBILITY.md` already wrote
for the completion announcement. Today every platform says "Solved together" to a person who
solved alone.

**Generated sentences are whole messages.** Each title's detail is one message, a plural over
the evidence count where a count drives the grammar (`Typed over # squares we had right`), so no code
appends an "s" to a noun fragment. The marathoner's two sittings read "both": a two is its own
key (`detailBoth`), as a zero would be, since the catalog has no exact-value branches. The
sprinter's window is a number arg read from the engine constant. A name never takes a possessive:
"Showing only {name}'s squares" became "Showing only the squares {name} solved", one sentence
with the name as an arg. Web's replay hint is its own sentence after the caption, not a suffix
glued on with a space.

**Titles and the vector.** `vectors/analysis/title-labels.json` freezes the sixteen labels and
outranks the catalog. `copy/titles.yaml` carries the same labels anyway, and
`packages/copy/src/titleLabels.test.ts` holds every catalog label equal to the vector's, with no
override and nothing extra: a label edited in one place and not the other fails CI. So the vector
stays the authority, and each platform reads one place, its `Copy.titles.*` accessors, for labels
and details alike, with notes and widths a translator can use. A translated label is a catalog
translation of a frozen English source; the vector pins English only. The platforms' vector tests
(web `titlesReadout.test.ts`, iOS `TitleLabelsVectorTests`, Android `TitleLabelsVectorTests`, API
`titleLabels.test.ts`) stay as they are and keep reading the vector. The details are the catalog's
alone; the vector never held them.

**The share card reads data, not the catalog.** `packages/share-card` imports nothing
(`share-card-is-standalone`), so it cannot import `@crossy/copy/server`, and should not: the same
builder runs in the browser and on the server. Its words arrive in its input, as the title copy
and the date already do: web fills them from `@crossy/copy/web`, the API from
`@crossy/copy/server`, the first keys that table holds. That is why `analysis` and `share` ship to
the server: the card's headline numbers are labelled by `analysis.stats.*`, the same keys as the
panel's, and `{count} sittings` is one key on the panel, under the card's time and in the link
preview's summary. Keys only the panel shows say `platforms: [web, ios, android]`. The card
cannot measure text, so each note gives the room its line has, from `BUDGETS` in
`packages/share-card/src/card.ts`; the card capitalizes its labels itself, so they are written in
sentence case.

**Durations.** Post-game has no duration in words. Every time (the active time, the ice breaker's
silence, the long hauler's span, the replay's playhead, the sealed clock) renders as clock digits,
`M:SS` under an hour and `H:MM:SS` from an hour, floored, never negative. Those digits stay a
format in code, passed as a `time` string, as the room's clock does: web `formatMSS` and
`formatDuration`, the card's `formatClock`, iOS and Android `formatMSS` and `AmbientClock`. A
spoken duration in units ("4 minutes") and a locale-aware duration formatter are a later decision,
taken with translations. Two facts the adopters should know, behavior not wording: the phones'
sealed pill shows wall time from the first fill while the panel shows active time, so one solved
room can show two times; and Android's `formatMSS` pads with the default locale's digits.

Kept apart on purpose: the legend's tap-to-isolate captions and hints are iOS and Android only
(web's legend rows isolate too but keep the plain caption); the Share card button's working and
failed states exist on iOS only; web's replay exists on web only; the link preview's one-line
summary is server only.

### The endgame's pick sentences: endgame (18.2)

`copy/endgame.yaml`, web, iOS and Android, never a server. Its 39 keys under `endgame.pick` are
the sentences a picked moment of the endgame can say (`design/post-game/ENDGAME.md` section 6).
They landed whole, ahead of every device, so a shipped device never meets a key it does not
know when the server starts sending a new kind of moment. Web reads them since 18.3
(`apps/web/src/endgame/sentences.ts`).

The surface's own words arrived with web, the first platform to draw the log (18.3): 21 keys
outside `endgame.pick`, for the head of the log, the board's spoken description, the log and the
list of moments, and the word detail. `endgame.sentenceJoin` joins a moment's sentences into a
paragraph, so a language that sets no space between sentences can say so; a device folds its
sentences through it. They ship to all three platforms; iOS and Android take what their own
arrangement uses and may override the rest.

**The server chooses the sentence, the catalog words it.** `GET /games/{id}/picks` sends each
sentence as a key and typed values. A device looks the key up under `endgame.pick`, formats each
value into the `string` or `number` the message declares, and joins the sentences in order. It
never chooses between sentences. So these keys are wire contract, the second place after titles
where a vector outranks the catalog: `vectors/endgame/sentence-keys.json` lists every key with its
argument names and value types, and `packages/copy/src/sentenceKeys.test.ts` holds the catalog to
it, with no override and nothing extra under the prefix. A key in use is never renamed or
removed; a new sentence is a new key, added to the vector first.

**Values.** A person is a display name, the viewer named like everyone else, and the message is
split at it so the name carries its colour dot (rich text, above). A word is `solve.clueName`. A
time or a span is clock digits passed as a `string` (durations, above). A count is the message's
one plural, with whole-sentence branches also where English never meets the singular. A tally or
a sitting's ordinal is a `number` that selects nothing. In two messages the count selects and is
not printed: "The square was right again within 0:08." or "The squares were", after a sentence
that counted the squares, so the two agree.

**Who a wrong-letter sentence names.** Never who typed the letter. It names who replaced or erased
it when that was someone else, and when the typist fixed their own letter the server sends a
passive form with no name (`wrongLetter.replacedPlain` and its three siblings). The choice is the
server's, a different key, never a select on the device.

**What the catalog's limits shaped.** One plural per message: a run's squares and the words they
finished are two sentences. No plural with a select: the viewer is named, not "You". No possessive
on a name: "3 finished squares that Ada placed". And a reserved word cannot be a key segment: the
break between sittings is `endgame.pick.sittingBreak.*`, since `break` is a keyword in Swift and
Kotlin.

Its `banned` list carries the endgame's voice: no causes and no judgement (`stuck`, `helped`,
`carried`, `saved`, `because`), no ranking (`fastest`, `slowest`, `rank`), and the solver's words
(`cell`, `slot`).

### The Live Activity: liveActivity (19.3)

`copy/liveActivity.yaml`, 4 keys, platform `widgets` (§6): the lock screen card and the Dynamic
Island of a room the person left running (the Quarters layout, 2026-12-14). What it shows in words
is three things: the counts (`liveActivity.progress`, `{filled} of {total}`); while Crosstopher is
awake for a beat, the beat in place of the room's name (`liveActivity.beat.join`,
`{initial} joins`, the newcomer's initial being the only name the lock screen has;
`liveActivity.beat.half`, `Halfway`; `liveActivity.beat.threeQuarters`, `Three quarters`); and,
once the room is solved, the solved line. The solved line is `completion.solved`, the app's key;
`completion` gained `widgets` in its header, and the widget reads the together form for every
solve, as the push alert does (PROTOCOL.md 12a), because the content-state says the room is
solved, not who solved it. The file's header records the regions' widths: the card's headline
fits about 16 characters beside him and the percentage; the compact and minimal regions hold him,
the percentage and the ring only.

Left as code: the percentage, formatted by the system's percent style (§4); the clock is digits, and its coarse day reading (`3 d`) and the infinity mark are
pinned by `vectors/live-activity/clock-schedule.json`, which outranks the catalog. Moving the day
unit into the catalog would mean `IslandPresentation` (CrossyProtocol) handing the widget a day
count rather than the vector's string, a contract question left for translations. Room names and
initials are the people's. The activity's data shape is unchanged.

### Site (19.3)

`copy/site.yaml`, 4 keys, web only, every one `manifest: true` (§6, "What the system reads"):
how the web app's static pages describe Crossy to a search engine, a link preview and a browser
tab. The home page's description and its preview picture's spoken description, and the iPhone
page's title and description. The home page's title and preview title, and the Safari sign-in
page's tab, are `common.appName`, the name the server's pages give their previews too. Notes give
the limits: about 30 characters in a tab, 60 in a preview's title, 150 in its description.
The description opens with the landing's line (2026-12-13), and the preview picture's words are
that line too. Left out: the preview picture (`public/og.svg`, `og.png`), art with its words
baked in; the privacy and terms pages, documents rather than interface; the iPhone page's body
and the Safari sign-in page's two lines, static interface still to catalog.

### The browser extension: browserExtension, pill (19.3)

The extension's one platform is `extension`, and it runs in Chrome, Firefox and Safari, so it was
cataloged and adopted in one PR. Two files, because the words divide by where they run:

- `copy/browserExtension.yaml`, 44 keys: the extension's own pages. The popup (finding the
  crossword on the page, signing in, the account it is signed in as and a mismatch with the web
  account, access to crossword sites, the hidden on-page button), the options page, and the
  three strings the browser reads from the manifest. Not `extension`, which is a Swift keyword
  the lint reserves.
- `copy/pill.yaml`, 6 keys: Play in Crossy, the extension's one action, on the button it adds to
  a publisher's page and in the popup, with the button's states. Its words are injected into
  another site's page, and its own surface keeps the content script's bundle to them (§6).

It reads the apps' keys where it says the same thing, widening their `platforms`: the name and
Sign out, the network, expired sign-in, guest and fallback errors (`common`), the Continue with
buttons and their failure line (`arrival.welcome`), the puzzle rejections (`create.error`), and the
stand-in for an unknown name (`room.unnamedPerson`). `common`, `arrival`, `create` and `room` gained
`extension` in their headers, and every key the extension does not read says
`platforms: [web, ios, android]`, the precedent `analysis` set for the server. `create.error`
gained two rejections for it, `solutionMissing` and `unknownFormat`, which web's New game page
reads too since it says every refusal `POST /puzzles` can give, and `invalidPuzzle` has an
extension override that mentions no JSON, since the person never saw any.
Wording reconciled the way the lobby was, with the pill's network line kept short to fit the
button.

**Servers send codes, the extension owns the words.** The extension used to show the API's
prose: `CODE: message` under the popup's button, the bare code on the pill with the line in its
tooltip, `NETWORK: could not reach <url>`, and `Sign-in failed:` followed by GoTrue's or the
provider's text. Now every failure crosses as a code and the extension reads one catalog key for
it; neither the server's responses nor the wire contract changed, and the extension no longer
keeps the `message` it is sent. `rejectionSentence` (`apps/extension/src/rejection.ts`, tested
over every code) maps what `POST /puzzles` can answer:

| Code                                                                                                         | Sentence                                                |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `UNAUTHORIZED`                                                                                               | `common.errors.unauthorized`                            |
| `FULL_ACCOUNT_REQUIRED`                                                                                      | `common.errors.fullAccountRequired`                     |
| `VALIDATION`                                                                                                 | `create.error.invalidPuzzle` (the extension's override) |
| `UNKNOWN_FORMAT`                                                                                             | `create.error.unknownFormat`                            |
| `SOLUTION_MISSING`                                                                                           | `create.error.solutionMissing`                          |
| `DIAGRAMLESS`, `OVERSIZE_GRID`, `DEGENERATE_GRID`, `REBUS_TOO_LONG`, `UNSOLVABLE_CELL`, `AMBIGUOUS_SOLUTION` | the `create.error` sentence web's new game page shows   |
| `INTERNAL`, a bare `HTTP_<status>`, any other code                                                           | `common.errors.unknown`                                 |

The popup shows the sentence under Play in Crossy; the pill says `pill.refused` and puts the
sentence in its tooltip. The same holds for the extension's own failures, which were free text
between its scripts and are now codes: an extraction fails as `notPuzzlePage`, `noPuzzle`,
`unreadable` or `unavailable` (`browserExtension.popup.*`), a sign-in as `cancelled`, `network` or
`failed` (`arrival.welcome.signInFailed`, `common.errors.network`). What was lost is diagnostic:
the HTTP status of a refused NYT fetch, and the provider's error text.

**What the browser reads, through `_locales`.** The manifest's `name`, `description` and
`action.default_title` are read by the browser, so no script can set them. They are catalog
entries marked `manifest: true` (`common.appName`, `browserExtension.store.description`,
`browserExtension.toolbar.title`), and the generator writes them to
`apps/extension/public/_locales/en/messages.json`, which the manifest names as `__MSG_…__` with
`default_locale: "en"`. Chosen over leaving the literals because it is the route that translates
a store listing: Chrome, Firefox and Safari read the same format. The build copies `_locales`
into `dist/`, the Firefox build carries it unchanged, and the Safari copy mirrors `dist/`.

**The pages hold no English.** `popup.html` and `options.html` are structure: each script sets
the page's title, the logo's spoken name and every element's text from the catalog as it loads
(`page-text.ts`). Rendering from script keeps the build a plain esbuild run with no templating
step; `page-text.test.ts` holds both files to no text and no spoken attribute of their own.

### Pages the servers render (19.3)

What a server writes for a person to read directly, all through `@crossy/copy/server`. No new
surface: each page lives with the concept it serves, and `common`, `join` and `completion` gained
`server` in their headers, with every key the server does not read marked
`platforms: [web, ios, android, extension]` or narrower.

| Where                                                       | Served by                                  | Keys                                                           |
| ----------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------- |
| The share link's page `/s/{token}`, its 404, the card's 404 | API (`share/shell.ts`, `share/routes.ts`)  | `share.page.*`, `share.card.untitled`                          |
| The invite link's page `/g/{code}`                          | API (`games/unfurl.ts`)                    | `join.link.*`                                                  |
| The short invite address `{invite-host}/{code}`             | API, host-scoped (`invite-host/routes.ts`) | `join.link.*`                                                  |
| The site name, the plain-text 429 on all four routes        | API                                        | `common.appName`, `common.page.tooManyRequests`                |
| The Live Activity completion alert (APNs `aps.alert`)       | session (`push/policy.ts`)                 | `completion.solved` (together), `completion.alert.unnamedRoom` |
| An invitation on a phone's lock screen                      | API (`crews/notifying.ts`)                 | `notifications.*`, `common.untitledRoom`                       |

`notifications` is a surface of its own and says three of `crews`' sentences again, because `crews` is
the apps' and its header does not name the server. The server table's test holds the two alike. Its
buttons and the line for a phone with notifications off are the iPhone's own.

Both invite hosts are the one API process, so only the session gained the dependency; the session
image built from `apps/session/Dockerfile` carries `@crossy/copy` in its `pnpm deploy` tree. The
alert is a literal `title` and `body`, not an APNs localization key, and `vectors/live-activity`
pins the content-state only, never the alert's words. PROTOCOL.md 12a calls the title "a fixed
line", so it reads the together form for every solve, a solo one included.

**Escaping.** Catalog text is plain text. A page escapes it as text (`apps/api/src/http/html.ts`,
`htmlText`, which leaves the apostrophe alone so English reads in the source as it renders); an arg
is caller data and is escaped with `escapeXml` as the pages always escaped it, found by a sentinel
so a translation may move or repeat it, and a page may wrap it in markup of its own (the invite
code in bold). `apps/api/src/publicPages.test.ts` renders every page and state twice: with the real
table, for the words and a hostile title; and with every catalog string bracketed, to prove nothing
a person reads is worded in code.

**Notes say the limits.** Link previews cut a title past about 60 characters and a description
past about 150; a browser tab shows about 30; a lock screen alert's title is one line and its body
about 40 characters.

Wording reconciled with the apps: the invite pages say room, since `join` bans game; the share
link's description is the solved line's select ("Solved on Crossy." or "Solved together on
Crossy.", solo when one person solved squares, web's `solvedCompany` rule); the replay's spoken
label calls it the solved board (`completion.mosaic`); both share states link with Open Crossy and
a link label carries no full stop; the card image's 404 says what the page says. Left as data: the
`/g/{code}` 404 is the REST error envelope (JSON, PROTOCOL.md §12), whose `message` stays
developer English.

**Names and placeholders.** A word that stands in for a missing person or name follows where it
lives:

- Rendered by the server for its own page or card: read the catalog. The server's card names a
  solver with no display name `analysis.unknownSolver`, as it names a departed one.
- Stored, or sent on the wire as a value clients display verbatim: unchanged, and the client
  cannot word it. `"former participant"` (PROTOCOL.md §4 and §12 pin it) and the anonymous
  account's default name `"Guest"` (stored in `users.display_name`) are both. A client may switch
  to its own key only where the wire already marks the case (a null, a flag); none does today, so a
  translated product needs a contract change: send a null name and let each client word it
  (`room.unnamedPerson`, `analysis.unknownSolver`), a decision for the owner.
- Content, not interface: the seeded starter puzzle and room names (`starter/starter-puzzle.ts`)
  and text ingestion synthesizes into a puzzle (the NYT byline for three or more constructors, the
  Guardian continuation clue "See 12"). Puzzles stay English (§1).

## 9. Settings adopted, and what comes next

**Settings, adopted** (web #391, Android #393, iOS #394). Every platform's Settings reads its
accessors; the code-to-key maps stayed (`reactionSetErrorOf` and friends) and only their
strings moved. The tests that pinned Settings English verbatim are gone; logic tests assert
against accessors (web `copy.test.ts`, Android `SettingsCopyLogicTests`, iOS
`SettingsCopyMapsTests`). The house rules those tests swept now hold once, in the lint
(§5), and the Settings copy doc is retired. Each platform shipped a first ratchet that fails
on a new Settings literal, each with a known gap:

- Web: `no-restricted-syntax` selectors in `eslint.config.js` (JSX text, string children, the
  spoken and read attributes, the Settings grammar's copy props), pinned by
  `copyRatchet.test.ts`, over a file list per surface: `Settings.tsx` and
  `ui/settings/**/*.tsx`, then arrival and shell, then the lobby (`AppShell.tsx`, `Home.tsx`,
  `CreateGame.tsx`, `newGame/**/*.tsx`), then the room (`LiveApp.tsx`, `GameToolbar.tsx`, `Clues.tsx`,
  `ui/checkVote/*.tsx` and the rest). Misses prose a function returns, so a second scan in the
  same test keeps prose literals out of the room's string-returning helpers (`roomLines.ts`,
  `roomActions.ts`, `voteView.ts` and their neighbours). Post-game adoption added the panel's
  components to the first and `analysisReadout.ts`, `titlesReadout.ts`, `sittingsReadout.ts` and
  `shareCardData.ts` to the second; the card's month names wait in `share/shareDate.ts`.
- Android: `SettingsCopyRatchetTests`, a source scan of the Settings files for literals in
  text slots. Misses a literal routed through a variable or a helper outside its list, and
  files outside its list. Runs locally only (§7).
- iOS: `CopyRatchetTests` (`SettingsCopyRatchetTests` until arrival), a line scan with a file
  list per surface: `Settings*.swift` and the views only Settings draws, then arrival and shell,
  then the lobby (its screens, cards, join sheet, scanner and code-keyed maps), then the room
  (the solve screen, room bar, roster, facts sheet, share menu, vote and reactions). Those lists
  may read only the `ArrivalCopy` maps, never a wording constant, and the room only the
  `RoomTerminal` members that are not copy. The room's speech composers (`ClueSpeech`,
  `SlotAccessibility`, `CheckVotePresentation`, `RoomCopyMaps`) take a stricter scan: no
  literal with a letter at all, since anything there is spoken. Same misses as Android, plus a
  literal on a later line than its call.

The 19.2 leftovers (the "Settings" label in the web `AppShell` menu and the Android tab bar,
onboarding's "Your name" placeholder on web) are rows in the arrival and shell change list.
The web `renderedText.test.tsx` snapshot pins rendered English on purpose: it catches a wrong
key wired to an element. After a deliberate wording change, regenerate it with `-u`.

**Arrival and shell, adopted** (web #397, iOS #398, Android #400), from the YAML and the change
list in the cataloging PR (#396): a row per string, with today's text, the catalog's, and
whether it changes. The arrival constants left both `ArrivalCopy` files, the tests that pinned
their English moved to accessors, and the ratchets took in the arrival and shell sources.

**The lobby, adopted** (iOS #402, web #403, Android #404), from the cataloging PR's change list
(#401). Both `ArrivalCopy` files keep only their code-keyed maps, which read keys, and
`emailOTPCodeLength`; the tests that pinned lobby English
read accessors, except the two lexicon sentences, which stay pinned on purpose. The ratchets took
in the lobby sources: web and iOS as listed above; Android in `LobbyCopyRatchetTests`, over
`PuzzlesScreen.kt`, `PuzzleCard.kt`, `JoinCodeScreen.kt`, `CreateGameScreen.kt`,
`RoomsListScreen.kt` minus the demo room button and the `RoomsHost`, `PuzzlesHost`, `JoinHost` and
`CreateHost` functions of `CrossyApp.kt`, plus a check that `ArrivalCopy.kt` holds no wording.

**The room, adopted** (web #406, iOS #407, Android #408), from the cataloging PR's change list
(#405). The room's copy tables (`ClueSpeech`, `CheckVoteCopy`, `RoomTerminal`, `RoomFactsCopy`,
`RosterCopy`, `VoteCopy`, `ShareRow` and their kin) lost their wording; their code-keyed maps read
keys, each select code through one mapping with a test that every value maps. iOS shows
`join.failed.title` over the lobby's code-keyed sentence where it printed a raw error. The
ratchets took in the room:

- Web: the copy selectors cover the room's components (`LiveApp.tsx`, `GameToolbar.tsx`,
  `Clues.tsx`, `SpectateBanner.tsx`, `AbandonedNotice.tsx`, `PartyView.tsx`, the vote, the
  reaction tray and ring), and a second scan keeps prose out of the string-returning helpers
  (`roomLines.ts`, `roomActions.ts`, `voteView.ts`). The rich-text lines split one message at its
  args (`richText.ts`).
- iOS: `CopyRatchetTests` scans the room's files, holds the speech composers to no letter-bearing
  literal, and bounds `RoomTerminal` reads to its non-copy members.
- Android: `RoomCopyRatchetTests` holds the room sources whole, `ClueBar.kt` but its analysis
  door, and `CrossyApp.kt`'s `RoomHost`, with a strict scan (`CopyRatchet.wordingIn`) for const
  tables, `when` branches and positional labels.

Each ratchet names the post-game literals it still allows (the sealed pill, "Solved together",
sittings, the analysis door). One fix rode along on Android: the time pill was a polite live
region whose label carried the ticking clock, so TalkBack could re-announce it every second; the
pill is now a plain button that speaks the time, and the weather dot is its own live region
holding only the connection word (`room.connection.status`).

**The completion moment and post-game, adopted** (share card words #410, web #411, iOS #412,
Android #413), from the cataloging PR's change list (#409). `packages/share-card` takes its words
as input, filled from `@crossy/copy/web` and `@crossy/copy/server`. Each platform keeps one title
map, exhaustive over the ladder (web `titleWords`, iOS and Android `TitleLadder`), and words the
solo or together select from one count. The ratchets took in the post-game, with every
left-for-later allowlist emptied:

- Web: the copy selectors cover the panel's components (`PanelTabs.tsx`, `AnalysisPanel.tsx`,
  `MomentumRibbon.tsx`, `CompletedMosaic.tsx`, `ContributionMosaic.tsx`, `CopyButton.tsx`,
  `share/ShareCardButton.tsx`), and the helper scan takes `analysisReadout.ts`,
  `titlesReadout.ts`, `sittingsReadout.ts` and `shareCardData.ts`. The card's month names wait in
  `share/shareDate.ts`.
- iOS: `CopyRatchetTests` scans the post-game files and holds `PostGameCopyMaps` to the strict
  scan; `RoomTerminal.completedNotice` is gone.
- Android: `PostGameCopyRatchetTests` holds the post-game sources with both scans, and
  `RoomCopyRatchetTests` holds `ClueBar.kt` whole; `AnalysisCopy` and `RoomTerminal` are gone.

**The browser extension, cataloged and adopted** (#414, one PR): `browserExtension` and `pill`
(§8). The popup, the options page, the pill, the code-keyed lines and the manifest's strings read
`@crossy/copy/extension`; the copy tables and the verbatim server lines are gone, and the tests
assert against accessors. The extension's ratchet is `no-restricted-syntax` in `eslint.config.js`
over every source in `apps/extension/src` (tests and synthetic puzzle fixtures exempt), pinned by
`apps/extension/src/copyRatchet.test.ts`. It watches the DOM sinks the extension builds by hand: a
text or spoken property (`textContent`, `innerText`, `title`, `placeholder`, `ariaLabel`, `alt`)
assigned a literal alone, in a concatenation or on one side of a choice; `setAttribute` on a
spoken attribute; markup assigned to `innerHTML` that holds words or a spoken attribute; the DOM
methods that take text (`replaceChildren`, `append`, `createTextNode` and kin); and a view
object's `label`, `title` or `line`. A second scan in the same test holds every source to no
prose literal at all, but for an HTTP auth scheme and the pill's own CSS and markup, which closes
most of the first scan's gaps (words routed through a variable, a helper's argument or a
code-carrying field). What both miss: a lowercase single word or other text the prose test does
not see as prose, text assembled from such fragments, and in markup, text before a later
template piece's first tag. `page-text.test.ts` holds the two HTML pages, and
`bundle.test.ts` holds the content scripts to the pill's words.

**The server pages, adopted** (19.3, one PR): the share and invite link pages, their link
previews, the plain-text 429 and 404 bodies, and the Live Activity completion alert read
`@crossy/copy/server` (§8, "Pages the servers render"); the server's card words a nameless solver
from the catalog. The same PR audited every place a client takes a string from a server response or
a WebSocket frame. No client shows or speaks server prose: web, iOS and Android key on the error
code and status, read a WebSocket `error` frame's `code` and drop its `message`, ignore the
`kicked` frame's `reason` and log a close reason at most, and the extension logs its diagnostics.
One client still branches on server prose: web's `joinError` (`apps/web/src/LiveApp.tsx`) tells a
removed member from a wrong invite code by searching the `message` of a `DENIED`, because
`POST /games/{id}/join` answers both with `DENIED` and 403. Telling them apart needs a protocol
change (a new REST code for the wrong code), proposed to the owner; until then the API's two
messages are load-bearing for web. The API's other `message` texts stay developer English: no
client reads them.

**What the system shows, cataloged and adopted** (19.3, one PR, one commit per area):

- The Live Activity (§6, "The iOS widget extension"; §8): the widget extension is the `widgets`
  platform with tables of its own, generated into its synchronized folder, so no project edit.
  `CopyRatchetTests` scans its sources.
- The apps' metadata (§6, "What the system reads"): `manifest: true` now marks any text a system
  reads from a shipped file; each iOS bundle's `InfoPlist.strings` (app, widgets, Safari) and the
  Android manifest's label read the catalog, and `app_name` is gone.
- The web pages' heads (§6; §8, "Site"): generated blocks in `index.html`, `public/ios.html` and
  `public/auth-ext-callback.html`.
- A pseudo-locale (§6, "Pseudo-locale"): generated for web on demand, Android's built in for debug
  builds, Xcode's documented.

Wording changed in one place: the Safari extension's localized display name is Crossy, where its
build setting says Safari (the template's default). The build setting stays as the base value,
like the others; equalizing it is a one-line project edit for the owner.

**What remains.** The `DENIED` split above; the "former participant" and "Guest" placeholders the
wire carries (§8, "Names and placeholders"); the legal pages (documents, not interface), the iOS
landing page's body and the Safari sign-in page's two lines (static interface in `apps/web/public`);
the preview picture's baked words (`og.svg`, `og.png`, art); the Live Activity clock's day unit
(pinned by `vectors/live-activity`); store listings beyond the extension's; dates on the share
card; the name suggestion word lists (they make a name, which is the person's data); the demo
rooms, including web's retired completion overlay; translations; and the locale-aware formatters
for times, durations and lists (§8), decided with translations.

**Then surface by surface,** using the inventory as the checklist (1,846 strings, about 1,100
concepts), with a wording pass per surface, since the copy is not held dear. Shared vocabulary
gets a `common` surface only where the concept, not just the English, is the same.

**Servers send codes, clients own wording.** Error responses carry stable codes (PROTOCOL.md §11,
§12) and every client keys on them; the one exception is the `DENIED` split above. What a server
renders for a person itself (its pages, the push alert, the card) reads `@crossy/copy/server`.

**The ratchet.** Each platform's ratchet widens to every surface as it moves onto the catalog,
until any new string literal in UI code fails (Android Lint's `SetTextI18n` and
`HardcodedText` may replace the source scan there). Pseudo-locales exist on all three (§6); a
pass through each with one on is the cheapest way to find what a ratchet missed.

**Translations.** `copy/locales/<bcp47>/<surface>.yaml`, key to text, plus per-platform
override text where the source has one. Each translation records a hash of the source text it
translated, so an English edit marks it stale. The generator emits `<locale>.lproj`,
`values-<locale>` and one TypeScript module per locale with the same type, the lint checks
args and plural categories against the locale (`Intl.PluralRules` knows the categories; no
dependency). A translation tool syncs by exporting from and importing into `copy/locales`; the
repo stays the source of truth, and a tool never writes generated outputs.
