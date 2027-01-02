// Catalog loading and lint (docs/design/copy-catalog.md, "Lint"). Every rule has a failing
// fixture here; a catalog with any diagnostic generates nothing.
import { describe, expect, it } from "vitest";
import { parseCatalog, type Diagnostic } from "./catalog";

const file = (source: string, path = "copy/settings.yaml") => ({
  path,
  source,
});

const settings = (
  messages: string,
  header = "platforms: [web, ios, android]",
) => file(`surface: settings\n${header}\nmessages:\n${messages}`);

const rules = (diagnostics: readonly Diagnostic[]) =>
  diagnostics.map((d) => d.rule);

describe("a surface behind a feature", () => {
  const title = `
  settings.title:
    text: Settings
    note: Screen title.
`;
  const surfaceWith = (header: string) =>
    parseCatalog([settings(title, header)]);

  it("says which feature it belongs to, and a surface that says none belongs to everybody", () => {
    const gated = surfaceWith("platforms: [web]\nfeature: crews");
    expect(gated.diagnostics).toEqual([]);
    expect(gated.catalog.surfaces[0]?.feature).toBe("crews");
    expect(
      surfaceWith("platforms: [web]").catalog.surfaces[0]?.feature,
    ).toBeNull();
  });

  it("bad-feature: the feature is a name", () => {
    expect(
      rules(surfaceWith("platforms: [web]\nfeature: [crews]").diagnostics),
    ).toEqual(["bad-feature"]);
  });
});

describe("a clean surface", () => {
  it("loads every entry kind with no diagnostics", () => {
    const { catalog, diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
    note: Screen title.
  settings.reactions.replaceHeading:
    text: Replace {emoji}
    args: { emoji: string }
    note: Sheet heading; emoji is the reaction being replaced.
  settings.profile.nameError.tooLong:
    text: "Use {max, plural, one {# character} other {# characters}} or fewer."
    args: { max: number }
    note: Name too long; max is the limit.
  settings.solving.footer:
    text: These settings apply to this device only.
    note: Page footer.
    overrides:
      web:
        text: These settings apply to this browser only.
        why: Web preferences live in one browser's storage.
  settings.solving.board.held:
    text: On because Increase Contrast is on in iOS Settings.
    platforms: [ios]
    note: Shown when the system setting forces the switch on.
`),
    ]);
    expect(diagnostics).toEqual([]);
    const [surface] = catalog.surfaces;
    expect(surface?.name).toBe("settings");
    expect(surface?.table).toBe("Settings");
    expect(surface?.messages.map((m) => m.key)).toEqual([
      "settings.title",
      "settings.reactions.replaceHeading",
      "settings.profile.nameError.tooLong",
      "settings.solving.footer",
      "settings.solving.board.held",
    ]);
    const held = surface?.messages.at(-1);
    expect(held?.platforms).toEqual(["ios"]);
    const footer = surface?.messages[3];
    expect(footer?.platforms).toEqual(["web", "ios", "android"]);
    expect(footer?.overrides.web?.text).toBe(
      "These settings apply to this browser only.",
    );
    expect(surface?.messages[2]?.args).toEqual([
      { name: "max", type: "number" },
    ]);
  });
});

describe("lint", () => {
  it("missing-note: every message carries a translator note", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
`),
    ]);
    expect(rules(diagnostics)).toEqual(["missing-note"]);
  });

  it("missing-note: a blank note does not count", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
    note: "  "
`),
    ]);
    expect(rules(diagnostics)).toEqual(["missing-note"]);
  });

  it("override-without-why: a platform difference must say why", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.solving.footer:
    text: These settings apply to this device only.
    note: Page footer.
    overrides:
      web:
        text: These settings apply to this browser only.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["override-without-why"]);
  });

  it("too-many-plurals: at most one plural or select per message", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.count:
    text: "{a, plural, one {# word} other {# words}} and {b, plural, one {# clue} other {# clues}}"
    args: { a: number, b: number }
    note: Two counts.
  settings.mixed:
    text: "{a, plural, one {# word} other {# words}} {who, select, me {by you} other {}}"
    args: { a: number, who: string }
    note: A count and a select.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "too-many-plurals",
      "too-many-plurals",
    ]);
  });

  it("too-many-plurals: also in an override", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.count:
    text: "{a, plural, one {# word} other {# words}}"
    args: { a: number, b: number }
    note: Counts.
    overrides:
      web:
        text: "{a, plural, one {# word} other {# words}}, {b, plural, one {# clue} other {# clues}}"
        why: Web shows both.
`),
    ]);
    expect(rules(diagnostics)).toContain("too-many-plurals");
  });

  it("unknown-placeholder: text may only use declared args", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.replace:
    text: Replace {emojii}
    args: { emoji: string }
    note: Heading.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["unknown-placeholder", "unused-arg"]);
  });

  it("unknown-placeholder: an override may not invent an arg", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.replace:
    text: Replace {emoji}
    args: { emoji: string }
    note: Heading.
    overrides:
      web:
        text: Replace {glyph}
        why: Web calls it a glyph.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["unknown-placeholder"]);
  });

  it("unknown-placeholder: # outside a plural branch is literal, so no arg is implied", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.key:
    text: "Press # to jump"
    note: Shortcut hint.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("bad-arg-type: args are string or number", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.onDay:
    text: On {day}
    args: { day: date }
    note: A date.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["bad-arg-type"]);
  });

  it("plural-needs-number and select-needs-string", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: "{n, plural, one {#} other {#}}"
    args: { n: string }
    note: Count.
  settings.b:
    text: "{p, select, x {X} other {Y}}"
    args: { p: number }
    note: Choice.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "plural-needs-number",
      "select-needs-string",
    ]);
  });

  it("missing-other: plural and select need an other branch", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: "{n, plural, one {#}}"
    args: { n: number }
    note: Count.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["missing-other"]);
  });

  it("bad-branch: plural branches are CLDR categories, select cases are identifiers", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: "{n, plural, single {#} other {#}}"
    args: { n: number }
    note: Count.
  settings.b:
    text: "{p, select, email-link {X} other {Y}}"
    args: { p: string }
    note: Choice.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["bad-branch", "bad-branch"]);
  });

  it("unknown-platform: in the surface header, an entry, or an override", () => {
    const { diagnostics } = parseCatalog([
      settings(
        `
  settings.a:
    text: A
    platforms: [ios, watchos]
    note: A.
  settings.b:
    text: B
    note: B.
    overrides:
      windows:
        text: B on Windows
        why: Windows.
`,
        "platforms: [web, ios, android, tvos]",
      ),
    ]);
    expect(rules(diagnostics)).toEqual([
      "unknown-platform",
      "unknown-platform",
      "unknown-platform",
    ]);
  });

  it("platform-outside-surface: an entry or override names a platform its surface lacks", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: A
    platforms: [extension]
    note: A.
  settings.b:
    text: B
    platforms: [ios]
    note: B.
    overrides:
      android:
        text: B on Android
        why: Android.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "platform-outside-surface",
      "platform-outside-surface",
    ]);
  });

  it("duplicate-key: within a file", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
    note: Title.
  settings.title:
    text: Preferences
    note: Title.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["duplicate-key"]);
  });

  it("duplicate-key: across files", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
    note: Title.
`),
      file(
        `surface: settings
platforms: [web]
messages:
  settings.title:
    text: Settings
    note: Title.
`,
        "copy/settings-more.yaml",
      ),
    ]);
    expect(rules(diagnostics)).toContain("duplicate-key");
  });

  it("identifier-collision: keys whose generated identifiers fold to the same case", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.skipFilled:
    text: A
    note: A.
  settings.skipfilled:
    text: B
    note: B.
`),
    ]);
    expect(rules(diagnostics)).toContain("identifier-collision");
  });

  it("identifier-collision: two keys that snake-case to one Android resource name", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a.bC:
    text: A
    note: A.
  settings.aB.c:
    text: B
    note: B.
`),
    ]);
    expect(rules(diagnostics)).toContain("identifier-collision");
  });

  it("identifier-collision: two surfaces whose resource files collide on a case-insensitive disk", () => {
    const { diagnostics } = parseCatalog([
      file(
        "surface: postGame\nplatforms: [ios]\nmessages:\n  postGame.a:\n    text: A\n    note: A.\n",
        "copy/postGame.yaml",
      ),
      file(
        "surface: postgame\nplatforms: [ios]\nmessages:\n  postgame.b:\n    text: B\n    note: B.\n",
        "copy/postgame-2.yaml",
      ),
    ]);
    expect(rules(diagnostics)).toContain("identifier-collision");
  });

  it("leaf-and-group: a key cannot be both a message and a prefix of another", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.reactions:
    text: Reactions
    note: Row.
  settings.reactions.intro:
    text: Intro
    note: Intro.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["leaf-and-group"]);
  });

  it("bad-key: dotted lower-camel segments, no reserved words", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.Title:
    text: A
    note: A.
  settings.skip_filled:
    text: B
    note: B.
  settings.reset.default:
    text: C
    note: C.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["bad-key", "bad-key", "bad-key"]);
  });

  it("key-outside-surface: a key starts with its surface name", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  room.title:
    text: Room
    note: Title.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["key-outside-surface"]);
  });

  it("unknown-field: a typo in an entry is an error, not a silent drop", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.title:
    text: Settings
    note: Title.
    ovverrides: {}
`),
    ]);
    expect(rules(diagnostics)).toEqual(["unknown-field"]);
  });

  it("manifest: a string the system reads from a shipped file is true or left out, with no args", () => {
    const { catalog, diagnostics } = parseCatalog([
      settings(
        `
  settings.name:
    text: Crossy
    manifest: true
    note: The extension's name.
  settings.plain:
    text: Settings
    note: Not read by the browser.
  settings.web:
    text: Crossy
    platforms: [web]
    manifest: true
    note: Read from a page's head on web, not the extension's manifest; allowed.
  settings.args:
    text: Crossy {version}
    args: { version: string }
    manifest: true
    note: The manifest has no args to give.
  settings.yes:
    text: Crossy
    manifest: yes
    note: A string, not true.
`,
        "platforms: [web, extension]",
      ),
    ]);
    expect(rules(diagnostics)).toEqual(["manifest", "manifest"]);
    const [surface] = catalog.surfaces;
    expect(surface?.messages[0]?.manifest).toBe(true);
    expect(surface?.messages[1]?.manifest).toBe(false);
    expect(surface?.messages[2]?.manifest).toBe(true);
  });

  it("not-a-string: YAML scalars that are not strings are rejected", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.flag:
    text: true
    note: A boolean by accident.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["not-a-string"]);
  });

  it("syntax: a malformed message is reported with its key", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.replace:
    text: Replace {emoji
    args: { emoji: string }
    note: Heading.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["syntax"]);
    expect(diagnostics[0]?.key).toBe("settings.replace");
  });

  it("apostrophe: an apostrophe right before { or # means something else to ICU tools", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.quote:
    text: Say '{name}'
    args: { name: string }
    note: Quote.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["apostrophe"]);
  });

  it("whitespace: no leading, trailing or doubled spaces (Android collapses them)", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: "Two  spaces"
    note: A.
  settings.b:
    text: " Leading"
    note: B.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["whitespace", "whitespace"]);
  });

  it("inline-comment: an unquoted value cut short by ' #' is an error, not a silent drop", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Checked # times
    note: A.
  settings.b:
    text: B
    note: The one form drops the number; otherwise write #.
    platforms: [web] # a trailing comment anywhere is refused too
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "inline-comment",
      "inline-comment",
      "inline-comment",
    ]);
  });

  it("inline-comment: # inside a quoted value, and comments on their own lines, are fine", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  # A section comment.
  settings.a:
    text: "{n, plural, one {# time} other {# times}}"
    args: { n: number }
    note: "A note that ends in #."
    # A comment between fields.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("yaml: a file that is not YAML reports and loads nothing", () => {
    const { catalog, diagnostics } = parseCatalog([file("surface: [unclosed")]);
    expect(rules(diagnostics)).toEqual(["yaml"]);
    expect(catalog.surfaces).toEqual([]);
  });
});

// House rules: checked on literal text only (base and every override), never on notes, `why`,
// arg names, ICU syntax or select branch keys.
describe("house rules", () => {
  it("em-dash: no em dash, and no spaced en dash standing in for one", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Saved — for good.
    note: A.
  settings.b:
    text: Saved – for good.
    note: B.
  settings.c:
    text: Saved.
    note: C — the note may use one.
    overrides:
      web:
        text: Saved — on this browser.
        why: Web — the why may use one.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["em-dash", "em-dash", "em-dash"]);
  });

  it("em-dash: an unspaced en dash in a range is fine", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Use 3–40 characters.
    note: A.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("exclamation: no exclamation mark as punctuation, in any branch or override", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Saved!
    note: A.
  settings.b:
    text: "{p, select, a {Welcome back!} other {Welcome}}"
    args: { p: string }
    note: B.
  settings.c:
    text: Solved, {name}!
    args: { name: string }
    note: C.
  settings.d:
    text: Saved.
    note: D!
    overrides:
      web:
        text: Saved on this browser!
        why: Web!
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "exclamation",
      "exclamation",
      "exclamation",
      "exclamation",
    ]);
  });

  it("exclamation: a bare ! naming a key is not punctuation", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Press / in a game to open them. ! and ? send the first two.
    note: A.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("loose-it: no sentence opens with It, which sends the reader back to find what it is", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: It failed.
    note: A.
  settings.b:
    text: The puzzle is too large. It's saved on this device only.
    note: B.
  settings.c:
    text: "{count, plural, one {It was right again.} other {They were right again.}}"
    args: { count: number }
    note: C.
  settings.d:
    text: Undo the word if it doesn't fit. Italic is on.
    note: It is fine here.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["loose-it", "loose-it", "loose-it"]);
  });

  it("ends-in-it: a sentence does not trail off in words such as in it", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: This link has no invite in it. Sign in.
    note: A.
  settings.b:
    text: A button with nothing on it.
    note: B.
  settings.c:
    text: "{count, plural, one {Look for it.} other {Look for the puzzles.}}"
    args: { count: number }
    note: C.
  settings.fine:
    text: We solved it. Add it to your library before the time limit.
    note: A verb and it, it inside a sentence, and the end of another word.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "ends-in-it",
      "ends-in-it",
      "ends-in-it",
    ]);
  });

  it("label-it: a button never ends in it or them, since it is read alone", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Check it
    note: A.
  settings.b:
    text: Already have the app? Open it
    note: B.
  settings.c:
    text: "{count, plural, one {Remove it} other {Remove them}}"
    args: { count: number }
    note: C.
  settings.d:
    text: Undo the word, or keep it.
    note: A sentence, which names the word first.
  settings.e:
    text: Submit
    note: Ends in the letters and is fine.
`),
    ]);
    expect(rules(diagnostics)).toEqual(["label-it", "label-it", "label-it"]);
  });

  it("three-dots: no three-dot ellipsis, marked or not", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Saving...
    note: A.
  settings.b:
    text: Save
    note: B...
    overrides:
      web:
        text: Wait... saving
        why: Web...
`),
    ]);
    expect(rules(diagnostics)).toEqual(["three-dots", "three-dots"]);
  });

  it("ellipsis: … only ends a text whose entry is marked", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Saving…
    note: A progress label without its mark.
  settings.b:
    text: Delete… account
    opensConfirmation: true
    note: Not at the end.
  settings.c:
    text: Sign out
    note: C.
    overrides:
      web:
        text: Sign out…
        why: Web asks first.
  settings.d:
    text: Delete account
    opensConfirmation: yes
    note: A string, not true.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "ellipsis",
      "ellipsis",
      "ellipsis",
      "ellipsis",
    ]);
  });

  it("ellipsis: a row that opens a confirmation may end in …, in every branch and override", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.delete:
    text: Delete account…
    opensConfirmation: true
    note: Opens a confirmation.
    overrides:
      web:
        text: Delete this account…
        why: Web names it.
  settings.leave:
    text: "{p, select, host {End game…} other {Leave game…}}"
    args: { p: string }
    opensConfirmation: true
    note: Opens a confirmation.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("ellipsis: a text naming work under way may end in … when its entry declares inProgress", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.saving:
    text: Saving…
    inProgress: true
    note: Label of the Save button while the save is in flight.
    overrides:
      web:
        text: Saving your name…
        why: Web names it.
  settings.working:
    text: "{p, select, send {Sending…} other {Verifying…}}"
    args: { p: string }
    inProgress: true
    note: Progress line.
`),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("ellipsis: inProgress keeps the other rules: … ends the text, true or left out, never with opensConfirmation", () => {
    const { diagnostics } = parseCatalog([
      settings(`
  settings.a:
    text: Saving… now
    inProgress: true
    note: Not at the end.
  settings.b:
    text: Saving…
    inProgress: yes
    note: A string, not true.
  settings.c:
    text: Delete account…
    opensConfirmation: true
    inProgress: true
    note: Both marks.
  settings.d:
    text: Saving...
    inProgress: true
    note: Three dots stay an error.
`),
    ]);
    expect(rules(diagnostics)).toEqual([
      "ellipsis",
      "ellipsis",
      "ellipsis",
      "three-dots",
    ]);
  });

  it("banned-term: a surface's banned words and phrases, any case, at the start of a word", () => {
    const { diagnostics } = parseCatalog([
      settings(
        `
  settings.a:
    text: Slot 1, {emoji}
    args: { emoji: string }
    note: A.
  settings.b:
    text: Reaction {position}
    args: { position: number }
    note: B.
    overrides:
      web:
        text: Your five slots, {position}
        why: Web.
  settings.c:
    text: "{p, select, a {Once the word is full} other {Next clue}}"
    args: { p: string }
    note: C.
`,
        `platforms: [web, ios, android]
banned:
  slot: Internal word. Name the position instead (Reaction 1).
  Once the word is full: Retired; it was false.`,
      ),
    ]);
    expect(rules(diagnostics)).toEqual([
      "banned-term",
      "banned-term",
      "banned-term",
    ]);
    expect(diagnostics[0]?.message).toContain("Name the position instead");
  });

  it("banned-term: literal text only, never notes, why, arg names, branch keys or word middles", () => {
    const { diagnostics } = parseCatalog([
      settings(
        `
  settings.a:
    text: "{slot, select, slot {A timeslot} other {Next}}"
    args: { slot: string }
    note: The slot.
    overrides:
      web:
        text: "{slot, select, slot {Timeslots} other {Next}}"
        why: The slot, on web.
`,
        `platforms: [web, ios, android]
banned:
  slot: Internal word.`,
      ),
    ]);
    expect(diagnostics).toEqual([]);
  });

  it("banned-term: every banned term says why", () => {
    const { diagnostics } = parseCatalog([
      settings(
        `
  settings.a:
    text: A
    note: A.
`,
        `platforms: [web, ios, android]
banned:
  slot: ""`,
      ),
    ]);
    expect(rules(diagnostics)).toEqual(["banned-term"]);
  });

  it("banned-term: a surface's list binds only that surface", () => {
    const { diagnostics } = parseCatalog([
      settings(
        `
  settings.a:
    text: A
    note: A.
`,
        `platforms: [web, ios, android]
banned:
  slot: Internal word.`,
      ),
      file(
        "surface: room\nplatforms: [web]\nmessages:\n  room.a:\n    text: Slot machine\n    note: A.\n",
        "copy/room.yaml",
      ),
    ]);
    expect(diagnostics).toEqual([]);
  });
});
