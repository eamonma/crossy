// The web's Solving registry against the cross-client manifest (vectors/settings/solving.json;
// its README is the format). The registry is the web's own source: each entry binds a manifest id
// to its localStorage key and its navigation pref, and the Solving section renders from it. This
// test fails on a missing, extra or misordered setting or group, a wrong kind, option list, copy
// key or default, so the page cannot drift from the other clients.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_NAV_PREFS, navPrefsDefaultsFor } from "../../input/prefs";
import {
  SOLVING_GROUPS,
  SOLVING_SETTINGS,
  copyText,
  settingsIn,
  type SolvingGroupId,
} from "./solvingRegistry";

const here = dirname(fileURLToPath(import.meta.url));

interface ManifestGroup {
  id: string;
  title: string;
  demo: string | null;
  footer?: string;
  platforms: string[];
}
interface ManifestSetting {
  id: string;
  kind: "switch" | "choice";
  options?: { value: string; label: string; explanation?: string }[];
  default: unknown;
  group: string;
  order: number;
  copy: Record<string, string>;
  platforms: string[];
}
const manifest = JSON.parse(
  readFileSync(
    resolve(here, "../../../../../vectors/settings/solving.json"),
    "utf8",
  ),
) as {
  page: { title: string; footer: string };
  groups: ManifestGroup[];
  settings: ManifestSetting[];
};

const groups = manifest.groups.filter((g) => g.platforms.includes("web"));
const settings = manifest.settings.filter((s) => s.platforms.includes("web"));

/** The manifest default on the web, per pointer: a scalar holds on both. */
function webDefault(s: ManifestSetting): {
  coarsePointer: unknown;
  finePointer: unknown;
} {
  const d = s.default;
  if (d !== null && typeof d === "object") {
    const web = (d as Record<string, unknown>).web;
    if (web !== null && typeof web === "object")
      return web as { coarsePointer: unknown; finePointer: unknown };
    return { coarsePointer: web, finePointer: web };
  }
  return { coarsePointer: d, finePointer: d };
}

describe("the web's Solving registry is pinned to vectors/settings/solving.json", () => {
  it("carries the manifest's web groups, in order, with their titles and demos", () => {
    expect(
      SOLVING_GROUPS.map((g) => ({
        id: g.id,
        title: g.title,
        demo: g.demo,
      })),
    ).toEqual(groups.map((g) => ({ id: g.id, title: g.title, demo: g.demo })));
  });

  it("carries exactly the manifest's web settings, each in its group and in order", () => {
    for (const g of groups)
      expect(
        settingsIn(g.id as SolvingGroupId).map((s) => s.id),
        g.id,
      ).toEqual(
        settings
          .filter((s) => s.group === g.id)
          .sort((a, b) => a.order - b.order)
          .map((s) => s.id),
      );
    expect(SOLVING_SETTINGS.map((s) => s.id).sort()).toEqual(
      settings.map((s) => s.id).sort(),
    );
  });

  it.each(settings)("$id: kind, copy keys and options", (m) => {
    const entry = SOLVING_SETTINGS.find((s) => s.id === m.id);
    expect(entry?.kind).toBe(m.kind);
    expect(entry?.group).toBe(m.group);
    expect(entry?.copy).toEqual(m.copy);
    if (entry?.kind === "choice") expect(entry.options).toEqual(m.options);
    else expect(m.options).toBeUndefined();
  });

  it.each(settings)(
    "$id: the default this browser resolves, on a coarse and a fine pointer",
    (m) => {
      const entry = SOLVING_SETTINGS.find((s) => s.id === m.id);
      const want = webDefault(m);
      expect(
        entry?.read(navPrefsDefaultsFor({ coarsePointer: true })),
        "coarse",
      ).toBe(want.coarsePointer);
      expect(
        entry?.read(navPrefsDefaultsFor({ coarsePointer: false })),
        "fine",
      ).toBe(want.finePointer);
    },
  );

  it("every copy key it names resolves to catalog text", () => {
    const keys = [
      ...SOLVING_GROUPS.map((g) => g.title),
      ...SOLVING_SETTINGS.flatMap((s) => [
        ...Object.values(s.copy),
        ...(s.kind === "choice"
          ? s.options.flatMap((o) =>
              o.explanation === undefined
                ? [o.label]
                : [o.label, o.explanation],
            )
          : []),
      ]),
    ];
    for (const key of keys) expect(copyText(key), key).not.toBe("");
  });
});

describe("each entry binds its stored key and its pref", () => {
  it("keeps the shipped localStorage keys, so a choice already made survives", () => {
    expect(
      Object.fromEntries(SOLVING_SETTINGS.map((s) => [s.id, s.storedKey])),
    ).toEqual({
      skipFilledInWord: "crossy:nav:skip-filled",
      endOfWord: "crossy:nav:end-of-word",
      spaceSwitchesDirection: "crossy:nav:space",
      skipFinishedClues: "crossy:nav:skip-finished-clues",
      backspaceIntoPreviousWord: "crossy:nav:backspace-into-previous-word",
      makeRoom: "crossy:nav:make-room",
    });
  });

  it("keeps the shipped stored values: flags as 1 and 0, the two choices as their pref strings", () => {
    const encoded = Object.fromEntries(
      SOLVING_SETTINGS.map((s) => [
        s.id,
        s.kind === "switch"
          ? [s.encode(true), s.encode(false)]
          : s.options.map((o) => s.encode(o.value)),
      ]),
    );
    expect(encoded).toEqual({
      skipFilledInWord: ["1", "0"],
      endOfWord: ["first-blank", "next-clue"],
      spaceSwitchesDirection: ["switch-direction", "clear-and-advance"],
      skipFinishedClues: ["1", "0"],
      backspaceIntoPreviousWord: ["1", "0"],
      makeRoom: ["1", "0"],
    });
  });

  it.each(SOLVING_SETTINGS)(
    "$id: write then read round-trips, decode undoes encode, junk decodes to nothing",
    (s) => {
      const values: (string | boolean)[] =
        s.kind === "switch" ? [true, false] : s.options.map((o) => o.value);
      for (const v of values) {
        const next = s.write(DEFAULT_NAV_PREFS, v as never);
        expect(s.read(next)).toBe(v);
        expect(s.decode(s.encode(v as never))).toBe(v);
      }
      expect(s.decode("junk")).toBeUndefined();
    },
  );

  it("skipFinishedClues writes the engine pref", () => {
    const entry = SOLVING_SETTINGS.find((s) => s.id === "skipFinishedClues");
    expect(
      entry?.kind === "switch" && entry.write(DEFAULT_NAV_PREFS, false),
    ).toEqual({ ...DEFAULT_NAV_PREFS, skipFinishedClues: false });
  });
});
