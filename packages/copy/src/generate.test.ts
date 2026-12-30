// The emitters (docs/design/copy-catalog.md, "Outputs"). The TypeScript output is executed, not
// just read; the native outputs are pinned line by line where the format is the risk (escaping,
// positional specifiers, plural hoisting) and as whole golden files for review.
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { parseCatalog, type Catalog } from "./catalog";
import {
  bindingDiagnostics,
  generate,
  generateRegions,
  PATHS,
} from "./generate";
import { REGION_BEGIN, REGION_END, spliceRegion } from "./emit/html";

const FIXTURE = `surface: settings
platforms: [web, ios, android]
messages:
  settings.title:
    text: Settings
    note: Screen title.
  settings.reactions.replaceHeading:
    text: Replace {emoji}
    args: { emoji: string }
    note: Sheet heading; emoji is the reaction being replaced.
  settings.reactions.position:
    text: Reaction {position}, {emoji}
    args: { position: number, emoji: string }
    note: Spoken label; position counts from 1.
  settings.profile.nameError.tooLong:
    text: "Use {max, plural, one {# character} other {# characters}} or fewer."
    args: { max: number }
    note: Name too long; max is the limit.
  settings.account.signedIn:
    text: "{provider, select, discord {Signed in with Discord} email {Signed in with email} other {Signed in}}"
    args: { provider: string }
    note: Account page; the provider the person signed in with.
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
  settings.escapes:
    text: "Say \\"hi\\" to Ada's 100% <b>& @you\\\\"
    note: Escaping fixture.
  settings.escapesWithArg:
    text: "100% of {name}'s squares"
    args: { name: string }
    note: Escaping fixture with an argument.
  settings.atStart:
    text: "@home or ?away"
    platforms: [android]
    note: Escaping fixture for Android's leading reference characters.
`;

function fixture(): Catalog {
  const { catalog, diagnostics } = parseCatalog([
    { path: "copy/settings.yaml", source: FIXTURE },
  ]);
  expect(diagnostics).toEqual([]);
  return catalog;
}

/** Transpile a generated TypeScript module and import it, so the test runs what apps run. */
async function load(source: string): Promise<Record<string, unknown>> {
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(
    `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
  );
}

type Fn = (args: Record<string, unknown>) => string;

describe("TypeScript (web, studio, extension, server)", () => {
  it("emits one module per table", () => {
    const out = generate(fixture());
    expect(out.has(PATHS.ts("web"))).toBe(true);
    expect(out.has(PATHS.ts("studio"))).toBe(true);
    expect(out.has(PATHS.ts("extension"))).toBe(true);
    expect(out.has(PATHS.ts("server"))).toBe(true);
  });

  it("gives the Studio's surfaces a table of their own", async () => {
    const surface = (name: string): { path: string; source: string } => ({
      path: `copy/${name}.yaml`,
      source: `surface: ${name}
platforms: [web]
messages:
  ${name}.title:
    text: The maker's ${name}
    note: Title.
  ${name}.count:
    text: "{count, plural, one {# entry} other {# entries}}"
    args: { count: number }
    note: A count.
`,
    });
    const names = ["solve", "studio", "studioClues", "studios"];
    const { catalog, diagnostics } = parseCatalog(names.map(surface));
    expect(diagnostics).toEqual([]);
    const out = generate(catalog);
    const web = await load(out.get(PATHS.ts("web"))!);
    const studio = await load(out.get(PATHS.ts("studio"))!);
    // A surface that only begins with the same letters is not the Studio's.
    expect(Object.keys(web["Copy"] as object)).toEqual(["solve", "studios"]);
    expect(Object.keys(studio["Copy"] as object)).toEqual([
      "studio",
      "studioClues",
    ]);
    await expect(out.get(PATHS.ts("studio"))).toMatchFileSnapshot(
      "__golden__/studio.ts.txt",
    );
  });

  it("lends the Studio an entry's name and the ways to join a list", async () => {
    const message = (key: string): string =>
      `  ${key}:\n    text: ${key.split(".").at(-1)}\n    note: A word.\n`;
    const source = (surface: string, keys: string[]) => ({
      path: `copy/${surface}.yaml`,
      source: `surface: ${surface}\nplatforms: [web]\nmessages:\n${keys.map(message).join("")}`,
    });
    const { catalog, diagnostics } = parseCatalog([
      source("common", ["common.list.two", "common.close"]),
      source("solve", ["solve.clueName", "solve.nextClue"]),
      source("studio", ["studio.title"]),
    ]);
    expect(diagnostics).toEqual([]);
    const out = generate(catalog);
    const { Copy: studio } = await load(out.get(PATHS.ts("studio"))!);
    expect(studio).toEqual({
      common: { list: { two: "two" } },
      solve: { clueName: "clueName" },
      studio: { title: "title" },
    });
    const { Copy: web } = await load(out.get(PATHS.ts("web"))!);
    expect(web).toMatchObject({ solve: { clueName: "clueName" } });
  });

  it("reads plain, placeholder, plural, select and override text", async () => {
    const { Copy } = (await load(
      generate(fixture()).get(PATHS.ts("web"))!,
    )) as {
      Copy: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    expect(Copy.settings.title).toBe("Settings");
    expect(
      (Copy.settings.reactions.replaceHeading as Fn)({ emoji: "🔥" }),
    ).toBe("Replace 🔥");
    expect(
      (Copy.settings.reactions.position as Fn)({ position: 1, emoji: "🔥" }),
    ).toBe("Reaction 1, 🔥");
    const tooLong = Copy.settings.profile.nameError.tooLong as Fn;
    expect(tooLong({ max: 1 })).toBe("Use 1 character or fewer.");
    expect(tooLong({ max: 2 })).toBe("Use 2 characters or fewer.");
    expect(tooLong({ max: 1000 })).toBe("Use 1,000 characters or fewer.");
    const signedIn = Copy.settings.account.signedIn as Fn;
    expect(signedIn({ provider: "discord" })).toBe("Signed in with Discord");
    expect(signedIn({ provider: "email" })).toBe("Signed in with email");
    expect(signedIn({ provider: "unknown" })).toBe("Signed in");
    expect(Copy.settings.solving.footer).toBe(
      "These settings apply to this browser only.",
    );
    expect(Copy.settings.escapes).toBe('Say "hi" to Ada’s 100% <b>& @you\\');
    expect((Copy.settings.escapesWithArg as Fn)({ name: "Ada" })).toBe(
      "100% of Ada’s squares",
    );
  });

  it("sets the web's apostrophes curly; every other table keeps the catalog's straight one", async () => {
    const out = generate(fixture());
    const web = (await load(out.get(PATHS.ts("web"))!)) as {
      Copy: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    expect(web.Copy.settings.escapes).toContain("Ada’s");
    // An argument is the caller's data, never retyped.
    expect((web.Copy.settings.escapesWithArg as Fn)({ name: "O'Hara" })).toBe(
      "100% of O'Hara’s squares",
    );
    // The note under each accessor quotes the catalog as written.
    expect(out.get(PATHS.ts("web"))).toContain('Say "hi" to Ada\'s 100%');
    expect(out.get(PATHS.iosStrings("Settings"))).toContain("Ada's");
    expect(out.get(PATHS.androidXml("settings"))).toContain("Ada\\'s");
  });

  it("leaves out keys restricted to other platforms, whole groups included", async () => {
    const { Copy } = (await load(
      generate(fixture()).get(PATHS.ts("web"))!,
    )) as {
      Copy: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    expect(Copy.settings.solving.board).toBeUndefined();
    expect(Copy.settings.atStart).toBeUndefined();
  });

  it("a platform with no keys still gets a module with an empty table", async () => {
    const { Copy } = await load(generate(fixture()).get(PATHS.ts("server"))!);
    expect(Copy).toEqual({});
  });

  it("types every accessor so a removed key is a compile error", () => {
    const web = generate(fixture()).get(PATHS.ts("web"))!;
    expect(web).toContain(
      "replaceHeading: (args: { emoji: string }): string =>",
    );
    expect(web).toContain("tooLong: (args: { max: number }): string =>");
    expect(web).toContain("} as const;");
  });

  it("matches the golden file", async () => {
    await expect(generate(fixture()).get(PATHS.ts("web"))).toMatchFileSnapshot(
      "__golden__/web.ts.txt",
    );
  });
});

describe("iOS (.strings, .stringsdict, Swift accessors)", () => {
  const strings = () => generate(fixture()).get(PATHS.iosStrings("Settings"))!;
  const dict = () => generate(fixture()).get(PATHS.iosStringsdict("Settings"))!;
  const swift = () => generate(fixture()).get(PATHS.swift)!;

  it("writes positional specifiers and escapes quotes and backslashes", () => {
    expect(strings()).toContain('"settings.title" = "Settings";');
    expect(strings()).toContain(
      '"settings.reactions.replaceHeading" = "Replace %1$@";',
    );
    expect(strings()).toContain(
      '"settings.reactions.position" = "Reaction %1$lld, %2$@";',
    );
    expect(strings()).toContain(
      '"settings.escapes" = "Say \\"hi\\" to Ada\'s 100% <b>& @you\\\\";',
    );
    expect(strings()).toContain(
      '"settings.escapesWithArg" = "100%% of %1$@\'s squares";',
    );
  });

  it("carries the translator note as a comment", () => {
    expect(strings()).toContain('/* Screen title. */\n"settings.title"');
  });

  it("uses the base text, never another platform's override, and keeps iOS-only keys", () => {
    expect(strings()).toContain(
      '"settings.solving.footer" = "These settings apply to this device only.";',
    );
    expect(strings()).toContain('"settings.solving.board.held"');
    expect(strings()).not.toContain("settings.atStart");
  });

  it("compiles a select to one string per case", () => {
    expect(strings()).toContain(
      '"settings.account.signedIn#discord" = "Signed in with Discord";',
    );
    expect(strings()).toContain(
      '"settings.account.signedIn#other" = "Signed in";',
    );
  });

  it("hoists a plural into whole sentences in the stringsdict", () => {
    expect(dict()).toContain("<key>settings.profile.nameError.tooLong</key>");
    expect(dict()).toContain("<string>%1$#@max@</string>");
    expect(dict()).toContain("<string>Use %1$lld character or fewer.</string>");
    expect(dict()).toContain(
      "<string>Use %1$lld characters or fewer.</string>",
    );
    expect(strings()).not.toContain("settings.profile.nameError.tooLong");
  });

  it("emits typed Swift accessors", () => {
    expect(swift()).toContain("public enum Copy {");
    expect(swift()).toContain("public static var title: String {");
    expect(swift()).toContain(
      "public static func replaceHeading(emoji: String) -> String {",
    );
    expect(swift()).toContain(
      "public static func position(position: Int, emoji: String) -> String {",
    );
    expect(swift()).toContain(
      "public static func tooLong(max: Int) -> String {",
    );
    expect(swift()).toContain(
      "public static func signedIn(provider: String) -> String {",
    );
    expect(swift()).not.toContain("atStart");
  });

  it("matches the golden files", async () => {
    await expect(strings()).toMatchFileSnapshot(
      "__golden__/Settings.strings.txt",
    );
    await expect(dict()).toMatchFileSnapshot(
      "__golden__/Settings.stringsdict.txt",
    );
    await expect(swift()).toMatchFileSnapshot("__golden__/Copy.swift.txt");
  });
});

describe("the iOS widget extension (widgets)", () => {
  // The widget extension is its own bundle and links no CrossyCopy, so its keys get their own
  // tables and accessors, written into a folder Xcode syncs into that target alone.
  const SOURCE = [
    {
      path: "copy/completion.yaml",
      source: `surface: completion
platforms: [ios, widgets]
messages:
  completion.solved:
    text: "{company, select, solo {Solved} other {Solved together}}"
    args: { company: string }
    note: The solved line.
  completion.panelView:
    text: Panel view
    platforms: [ios]
    note: The app only.
`,
    },
    {
      path: "copy/liveActivity.yaml",
      source: `surface: liveActivity
platforms: [widgets]
messages:
  liveActivity.progress:
    text: "{filled} of {total}"
    args: { filled: number, total: number }
    note: Squares filled of the total.
  liveActivity.people:
    text: "{count, plural, one {# solver} other {# solvers}}"
    args: { count: number }
    note: Plural fixture.
  liveActivity.room:
    text: Room
    note: Override fixture.
    overrides:
      widgets:
        text: The room
        why: Fixture for a widget override.
`,
    },
  ];
  const out = () => {
    const { catalog, diagnostics } = parseCatalog(SOURCE);
    expect(diagnostics).toEqual([]);
    return generate(catalog);
  };

  it("writes the widget's own tables, holding only the keys it ships", () => {
    const o = out();
    const live = o.get(PATHS.widgetStrings("LiveActivity"))!;
    expect(live).toContain('"liveActivity.progress" = "%1$lld of %2$lld";');
    expect(live).toContain('"liveActivity.room" = "The room";');
    const completion = o.get(PATHS.widgetStrings("Completion"))!;
    expect(completion).toContain(
      '"completion.solved#other" = "Solved together";',
    );
    expect(completion).not.toContain("completion.panelView");
    expect(o.get(PATHS.widgetStringsdict("LiveActivity"))).toContain(
      "<string>%1$lld solvers</string>",
    );
    expect(o.has(PATHS.widgetStringsdict("Completion"))).toBe(false);
  });

  it("keeps widget keys out of the app's tables and accessors", () => {
    const o = out();
    expect(o.has(PATHS.iosStrings("LiveActivity"))).toBe(false);
    expect(o.get(PATHS.iosStrings("Completion"))).toContain(
      "completion.panelView",
    );
    expect(o.get(PATHS.swift)).not.toContain("liveActivity");
  });

  it("emits internal accessors that look up in the bundle the file compiles into", () => {
    const swift = out().get(PATHS.widgetSwift)!;
    expect(swift).toContain("\nenum Copy {");
    expect(swift).not.toContain("public ");
    expect(swift).toContain(
      "static func progress(filled: Int, total: Int) -> String {",
    );
    expect(swift).toContain(
      'CopyTable.format("liveActivity.progress", "LiveActivity", filled, total)',
    );
    expect(swift).toContain("#if SWIFT_PACKAGE");
    expect(swift).toContain("Bundle.module");
    expect(swift).toContain("Bundle(for: BundleToken.self)");
    expect(swift).not.toContain("panelView");
  });

  it("writes the widget's accessors even when no key ships there", () => {
    expect(generate(fixture()).get(PATHS.widgetSwift)).toContain(
      "\nenum Copy {\n}",
    );
  });

  it("matches the golden file", async () => {
    await expect(out().get(PATHS.widgetSwift)).toMatchFileSnapshot(
      "__golden__/WidgetCopy.swift.txt",
    );
  });
});

describe("Android (strings.xml, Kotlin accessors)", () => {
  const xml = () => generate(fixture()).get(PATHS.androidXml("settings"))!;
  const kotlin = () => generate(fixture()).get(PATHS.kotlin)!;

  it("names resources in snake case", () => {
    expect(xml()).toContain('<string name="settings_title">Settings</string>');
    expect(xml()).toContain(
      '<string name="settings_reactions_replace_heading">Replace %1$s</string>',
    );
    expect(xml()).toContain(
      '<string name="settings_reactions_position">Reaction %1$,d, %2$s</string>',
    );
  });

  it("escapes apostrophes, quotes, backslashes, markup and leading @ or ?", () => {
    expect(xml()).toContain(
      `<string name="settings_escapes" formatted="false">Say \\"hi\\" to Ada\\'s 100% &lt;b&gt;&amp; @you\\\\</string>`,
    );
    expect(xml()).toContain(
      `<string name="settings_escapes_with_arg">100%% of %1$s\\'s squares</string>`,
    );
    expect(xml()).toContain(
      `<string name="settings_at_start">\\@home or ?away</string>`,
    );
  });

  it("hoists a plural into whole sentences", () => {
    expect(xml()).toContain(
      '<plurals name="settings_profile_name_error_too_long">',
    );
    expect(xml()).toContain(
      '<item quantity="one">Use %1$,d character or fewer.</item>',
    );
    expect(xml()).toContain(
      '<item quantity="other">Use %1$,d characters or fewer.</item>',
    );
  });

  it("compiles a select to one string per case", () => {
    expect(xml()).toContain(
      '<string name="settings_account_signed_in__discord">Signed in with Discord</string>',
    );
    expect(xml()).toContain(
      '<string name="settings_account_signed_in__other">Signed in</string>',
    );
  });

  it("leaves out iOS-only keys and uses the base text", () => {
    expect(xml()).not.toContain("settings_solving_board_held");
    expect(xml()).toContain("These settings apply to this device only.");
  });

  it("emits typed Kotlin accessors over R ids", () => {
    expect(kotlin()).toContain("object Copy {");
    expect(kotlin()).toContain(
      "val title: String get() = CopyRuntime.string(R.string.settings_title)",
    );
    expect(kotlin()).toContain(
      "fun replaceHeading(emoji: String): String = CopyRuntime.string(R.string.settings_reactions_replace_heading, emoji)",
    );
    expect(kotlin()).toContain(
      "fun tooLong(max: Int): String = CopyRuntime.plural(R.plurals.settings_profile_name_error_too_long, max, max)",
    );
    expect(kotlin()).toContain(
      '"discord" -> CopyRuntime.string(R.string.settings_account_signed_in__discord)',
    );
    expect(kotlin()).toContain(
      "else -> CopyRuntime.string(R.string.settings_account_signed_in__other)",
    );
  });

  it("matches the golden files", async () => {
    await expect(xml()).toMatchFileSnapshot("__golden__/copy_settings.xml.txt");
    await expect(kotlin()).toMatchFileSnapshot("__golden__/Copy.kt.txt");
  });
});

it("is deterministic", () => {
  const a = [...generate(fixture())];
  const b = [...generate(fixture())];
  expect(a).toEqual(b);
});

it("ignores the marks that only the lint reads (opensConfirmation, inProgress)", () => {
  const entry = (mark: string) => `surface: settings
platforms: [web, ios, android]
messages:
  settings.saving:
    text: Saving…
${mark}    note: Progress label.
`;
  const outputs = (mark: string) => {
    const { catalog, diagnostics } = parseCatalog([
      { path: "copy/settings.yaml", source: entry(mark) },
    ]);
    expect(diagnostics).toEqual([]);
    return [...generate(catalog)];
  };
  expect(outputs("    inProgress: true\n")).toEqual(
    outputs("    opensConfirmation: true\n"),
  );
});

describe("more than one surface", () => {
  const two = () => {
    const { catalog, diagnostics } = parseCatalog([
      {
        path: "copy/arrival.yaml",
        source: `surface: arrival
platforms: [web, ios, android]
messages:
  arrival.code.hint:
    text: We sent a code to {email}.
    args: { email: string }
    note: Under the code field.
  arrival.guest.watch:
    text: Watch as a guest
    platforms: [web]
    note: Web only.
`,
      },
      { path: "copy/settings.yaml", source: FIXTURE },
    ]);
    expect(diagnostics).toEqual([]);
    return generate(catalog);
  };

  it("writes one table per surface on iOS and Android, each holding only its own keys", () => {
    const out = two();
    const arrival = out.get(PATHS.iosStrings("Arrival"))!;
    expect(arrival).toContain(
      '"arrival.code.hint" = "We sent a code to %1$@.";',
    );
    expect(arrival).not.toContain("settings.");
    expect(out.get(PATHS.iosStrings("Settings"))).not.toContain("arrival.");
    const xml = out.get(PATHS.androidXml("arrival"))!;
    expect(xml).toContain(
      '<string name="arrival_code_hint">We sent a code to %1$s.</string>',
    );
    expect(xml).not.toContain("settings_");
    expect(out.get(PATHS.androidXml("settings"))).not.toContain("arrival_");
  });

  it("writes a stringsdict only for a surface with an iOS plural", () => {
    const out = two();
    expect(out.has(PATHS.iosStringsdict("Settings"))).toBe(true);
    expect(out.has(PATHS.iosStringsdict("Arrival"))).toBe(false);
  });

  it("points each Swift accessor at its own surface's table", () => {
    const swift = two().get(PATHS.swift)!;
    expect(swift).toContain(
      'CopyTable.format("arrival.code.hint", "Arrival", email)',
    );
    expect(swift).toContain('CopyTable.string("settings.title", "Settings")');
  });

  it("puts every surface in one Kotlin object and one TypeScript table per platform", async () => {
    const out = two();
    const kotlin = out.get(PATHS.kotlin)!;
    expect(kotlin).toContain("object arrival {");
    expect(kotlin).toContain("object settings {");
    expect(kotlin).toContain(
      "fun hint(email: String): String = CopyRuntime.string(R.string.arrival_code_hint, email)",
    );
    const { Copy } = (await load(out.get(PATHS.ts("web"))!)) as {
      Copy: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    expect((Copy.arrival.code.hint as Fn)({ email: "a@b.co" })).toBe(
      "We sent a code to a@b.co.",
    );
    expect(Copy.arrival.guest.watch).toBe("Watch as a guest");
    expect(Copy.settings.title).toBe("Settings");
    const ext = (await load(out.get(PATHS.ts("extension"))!)) as {
      Copy: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    expect(ext.Copy.arrival).toBeUndefined();
  });

  it("exports each surface as its own binding, so a bundler keeps only the surfaces a script reads", async () => {
    const web = await load(two().get(PATHS.ts("web"))!);
    const { Copy } = web as { Copy: Record<string, unknown> };
    expect(web["arrival"]).toBe(Copy["arrival"]);
    expect(web["settings"]).toBe(Copy["settings"]);
    const ext = await load(two().get(PATHS.ts("extension"))!);
    expect(ext["arrival"]).toBeUndefined();
    // The helpers are marked pure: a script that reads no plural keeps no Intl object.
    const source = two().get(PATHS.ts("web"))!;
    expect(source).toContain(
      'const plural = /* @__PURE__ */ new Intl.PluralRules("en");',
    );
    expect(source).toContain(
      'const integer = /* @__PURE__ */ new Intl.NumberFormat("en");',
    );
  });

  it("leaves the notes out of the extension's table, whose unminified bundles would carry every comment into a publisher's page", async () => {
    const { catalog, diagnostics } = parseCatalog([
      {
        path: "copy/pill.yaml",
        source: `surface: pill
platforms: [web, extension]
messages:
  pill.play:
    text: Play in Crossy
    note: The button's label.
`,
      },
    ]);
    expect(diagnostics).toEqual([]);
    const out = generate(catalog);
    expect(out.get(PATHS.ts("web"))).toContain("Note: The button's label.");
    const ext = out.get(PATHS.ts("extension"))!;
    expect(ext).not.toContain("/**");
    expect(ext).not.toContain("Note:");
    const { Copy } = (await load(ext)) as {
      Copy: { pill: { play: string } };
    };
    expect(Copy.pill.play).toBe("Play in Crossy");
  });
});

describe("the extension's _locales (what the browser reads from its manifest)", () => {
  const SOURCE = `surface: settings
platforms: [web, extension]
messages:
  settings.name:
    text: Crossy
    manifest: true
    note: The extension's name in the toolbar and the store.
  settings.title:
    text: Settings
    note: Not read by the browser.
  settings.price:
    text: "Costs $5, or 100% of \\"nothing\\""
    manifest: true
    note: Escaping fixture; Chrome reads $ as a placeholder mark.
  settings.tooltip:
    text: Add to Crossy
    manifest: true
    note: The toolbar button's tooltip.
    overrides:
      extension:
        text: Play in Crossy
        why: Fixture for the override.
`;
  const locale = () => {
    const { catalog, diagnostics } = parseCatalog([
      { path: "copy/settings.yaml", source: SOURCE },
    ]);
    expect(diagnostics).toEqual([]);
    return generate(catalog).get(PATHS.extensionLocale);
  };

  it("writes the manifest's strings, named in snake case, with the note as the description", () => {
    const messages = JSON.parse(locale()!) as Record<
      string,
      { message: string; description: string }
    >;
    expect(Object.keys(messages)).toEqual([
      "settings_name",
      "settings_price",
      "settings_tooltip",
    ]);
    expect(messages["settings_name"]).toEqual({
      message: "Crossy",
      description: "The extension's name in the toolbar and the store.",
    });
  });

  it("escapes $, which Chrome reads as a placeholder mark, and ships the extension's override", () => {
    const messages = JSON.parse(locale()!) as Record<
      string,
      { message: string }
    >;
    expect(messages["settings_price"]?.message).toBe(
      'Costs $$5, or 100% of "nothing"',
    );
    expect(messages["settings_tooltip"]?.message).toBe("Play in Crossy");
  });

  it("leaves out a manifest entry that does not ship to the extension", () => {
    const { catalog, diagnostics } = parseCatalog([
      {
        path: "copy/settings.yaml",
        source: `${SOURCE}  settings.iosOnly:
    text: Read by iOS
    platforms: [web]
    manifest: true
    note: Read from somewhere else.
`,
      },
    ]);
    expect(diagnostics).toEqual([]);
    expect(generate(catalog).get(PATHS.extensionLocale)).not.toContain(
      "settings_ios_only",
    );
  });

  it("writes nothing when no entry is read from the manifest", () => {
    expect(generate(fixture()).has(PATHS.extensionLocale)).toBe(false);
  });

  it("matches the golden file", async () => {
    await expect(locale()).toMatchFileSnapshot("__golden__/messages.json.txt");
  });
});

describe("the iOS bundles' InfoPlist.strings (what iOS reads from Info.plist)", () => {
  const SOURCES = (extra = "") => [
    {
      path: "copy/common.yaml",
      source: `surface: common
platforms: [web, ios, android, extension]
messages:
  common.appName:
    text: Crossy
    manifest: true
    note: The product's name.
${extra}`,
    },
    {
      path: "copy/join.yaml",
      source: `surface: join
platforms: [ios, android]
messages:
  join.scanPermission:
    text: Crossy uses the camera to scan a room's "invite" code.
    platforms: [ios]
    manifest: true
    note: The camera prompt.
`,
    },
  ];
  const load = (extra = "") => {
    const { catalog, diagnostics } = parseCatalog(SOURCES(extra));
    expect(diagnostics).toEqual([]);
    return catalog;
  };

  it("writes each bundle's bound keys under their Info.plist names", () => {
    const out = generate(load());
    const app = out.get(PATHS.infoPlistStrings("app"))!;
    expect(app).toContain('"CFBundleDisplayName" = "Crossy";');
    expect(app).toContain('"CFBundleName" = "Crossy";');
    expect(app).toContain(
      '"NSCameraUsageDescription" = "Crossy uses the camera to scan a room\'s \\"invite\\" code.";',
    );
    expect(app).toContain("/* The camera prompt. */");
    for (const bundle of ["widgets", "safari"] as const) {
      const strings = out.get(PATHS.infoPlistStrings(bundle))!;
      expect(strings).toContain('"CFBundleDisplayName" = "Crossy";');
      expect(strings).not.toContain("NSCameraUsageDescription");
    }
  });

  it("skips a bundle whose keys the catalog lacks", () => {
    expect(generate(fixture()).has(PATHS.infoPlistStrings("app"))).toBe(false);
  });

  it("reports a bound key the system cannot read, and a manifest entry no bundle binds", () => {
    const { catalog } = parseCatalog([
      {
        path: "copy/common.yaml",
        source: `surface: common
platforms: [ios]
messages:
  common.appName:
    text: Crossy
    note: Not marked.
  common.stray:
    text: Read by nothing
    manifest: true
    note: No bundle names it.
`,
      },
    ]);
    expect(bindingDiagnostics(catalog).map((d) => [d.rule, d.key])).toEqual([
      ["manifest", "common.appName"],
      ["manifest", "common.stray"],
    ]);
    expect(bindingDiagnostics(load())).toEqual([]);
  });

  it("matches the golden file", async () => {
    await expect(
      generate(load()).get(PATHS.infoPlistStrings("app")),
    ).toMatchFileSnapshot("__golden__/InfoPlist.strings.txt");
  });
});

describe("the web pages' heads (what crawlers, previews and tabs read)", () => {
  const SOURCES = [
    {
      path: "copy/common.yaml",
      source: `surface: common
platforms: [web, ios]
messages:
  common.appName:
    text: Crossy
    manifest: true
    note: The product's name.
`,
    },
    {
      path: "copy/site.yaml",
      source: `surface: site
platforms: [web]
messages:
  site.description:
    text: Solve the crossword together, live. Open a puzzle, share the link, and fill the grid with friends in real time.
    manifest: true
    note: The site's description.
  site.image.alt:
    text: A "black" square & Ada's two eyes
    manifest: true
    note: Escaping fixture.
  site.ios.title:
    text: Crossy for iPhone
    manifest: true
    note: The iOS page's title.
  site.ios.description:
    text: The Crossy iPhone app is in beta.
    manifest: true
    note: The iOS page's description.
  site.ios.image.alt:
    text: Crossy for iPhone preview card.
    manifest: true
    note: The iOS page's image alt.
`,
    },
  ];
  const load = () => {
    const { catalog, diagnostics } = parseCatalog(SOURCES);
    expect(diagnostics).toEqual([]);
    return catalog;
  };
  const head = (page: "index" | "ios" | "authCallback", indent = "    ") =>
    generateRegions(load()).get(PATHS.webPage(page))!(indent);

  it("writes the title and each text meta tag, one line when it fits in 80 columns", () => {
    const lines = head("index");
    expect(lines[0]).toBe("    <title>Crossy</title>");
    expect(lines).toContain(
      '    <meta property="og:title" content="Crossy" />',
    );
    expect(lines.join("\n")).toContain(
      [
        "    <meta",
        '      name="description"',
        '      content="Solve the crossword together, live. Open a puzzle, share the link, and fill the grid with friends in real time."',
        "    />",
      ].join("\n"),
    );
  });

  it("escapes attribute text, and sets the apostrophe curly as the web table does", () => {
    expect(head("index").join("\n")).toContain(
      'content="A &quot;black&quot; square &amp; Ada’s two eyes"',
    );
  });

  it("writes each page only its own tags", () => {
    const ios = head("ios");
    expect(ios[0]).toBe("    <title>Crossy for iPhone</title>");
    expect(ios).toContain(
      '    <meta property="og:url" content="https://crossy.party/ios" />',
    );
    expect(ios).toContain(
      '    <meta property="og:image" content="https://crossy.party/og-ios.png" />',
    );
    expect(ios).toContain(
      '    <meta property="og:title" content="Crossy for iPhone" />',
    );
    expect(ios).toContain(
      '    <meta property="og:image:alt" content="Crossy for iPhone preview card." />',
    );
    expect(ios).toContain(
      '    <meta name="twitter:card" content="summary_large_image" />',
    );
    expect(head("authCallback")).toEqual(["    <title>Crossy</title>"]);
  });

  it("skips a page whose keys the catalog lacks", () => {
    expect(generateRegions(fixture()).size).toBe(0);
  });

  it("splices the block between the markers at the marker's indent, and nothing else", () => {
    const page = [
      "<head>",
      '  <meta charset="UTF-8" />',
      `  ${REGION_BEGIN}`,
      "  <title>Old</title>",
      `  ${REGION_END}`,
      "</head>",
      "",
    ].join("\n");
    const render = generateRegions(load()).get(PATHS.webPage("authCallback"))!;
    const spliced = spliceRegion(page, render)!;
    expect(spliced).toBe(
      page.replace("<title>Old</title>", "<title>Crossy</title>"),
    );
    expect(spliceRegion(spliced, render)).toBe(spliced);
    expect(spliceRegion("<head></head>", render)).toBeNull();
  });

  it("reports a key a page reads that is not marked, and a marked web entry no page reads", () => {
    const { catalog } = parseCatalog([
      {
        path: "copy/site.yaml",
        source: `surface: site
platforms: [web]
messages:
  site.description:
    text: Solve together.
    note: Not marked.
  site.stray:
    text: Read by nothing
    manifest: true
    note: No page names it.
`,
      },
    ]);
    expect(bindingDiagnostics(catalog).map((d) => [d.rule, d.key])).toEqual([
      ["manifest", "site.description"],
      ["manifest", "site.stray"],
    ]);
    expect(bindingDiagnostics(load())).toEqual([]);
  });

  it("matches the golden file", async () => {
    await expect(`${head("index").join("\n")}\n`).toMatchFileSnapshot(
      "__golden__/index.html.head.txt",
    );
  });
});
