// The Titles section's contract (design/post-game/TITLES.md; PROTOCOL §12 titles row): the wire's
// {userId, title, evidence} resolves to render-ready cards in ladder-rank (wire) order, names and
// colors ride the same resolution the legend and the mosaic use, an unknown key from a newer
// server is dropped (the MUST-ignore rule, how the ladder grows without client lockstep), and an
// empty array yields no cards so the panel renders no section (the solo rule). Evidence formats
// per rung semantics: counts as counts (pluralized), whole-seconds rungs as M:SS through the same
// formatMSS the header uses, no-evidence rungs as their fixed line, and a numeric rung with a
// missing number drops the line rather than printing a blank. The amended law rides the copy: a
// card cites only its own number, never a rate or a rank.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { BURST_WINDOW_MS, TITLE_LADDER } from "@crossy/engine";
import type { TitleKey } from "@crossy/engine";
import type { Roster } from "./mosaicReveal";
import type { WireTitle } from "./completionAttribution";
import type { LegendMember } from "./analysisReadout";
import { formatMSS } from "./analysisReadout";
import { TITLE_COPY, titleCards, titleCopyOf } from "./titlesReadout";

const members: LegendMember[] = [
  { userId: "u-mara", name: "Mara", color: "#e5484d" },
  { userId: "me", name: "Real Name", color: "#3e63dd" },
  { userId: "u-jia", name: "Jia", color: "#12a594" },
];

const roster: Roster = {
  "u-mara": { color: "#red-resolved" },
  me: { color: "#indigo-resolved" },
  "u-jia": { color: "#teal-resolved" },
};

function award(
  userId: string,
  title: string,
  evidence: number | null,
): WireTitle {
  return { userId, title, evidence };
}

describe("TITLE_COPY labels are the cross-client vector (TITLES.md; PROTOCOL §12; SHARE.md)", () => {
  // The web TITLE_COPY labels are the ratified card copy: promoted to shared normative ground so the
  // server-rendered share card credits a title with the exact words the web panel paints (native
  // apps consume the server card PNG). If a web label ever drifts from the frozen vector, this fails.
  // LABELS ONLY: the detail line under a label interpolates the solve's stats and stays client-owned,
  // so it is not pinned here.
  const here = dirname(fileURLToPath(import.meta.url));
  const vector = JSON.parse(
    readFileSync(
      resolve(here, "../../../../vectors/analysis/title-labels.json"),
      "utf8",
    ),
  ) as { labels: { key: string; label: string }[] };

  it("carries exactly the pinned labels, byte for byte, keyed by the wire title key", () => {
    const fromCopy = Object.fromEntries(
      Object.entries(TITLE_COPY).map(([key, copy]) => [key, copy.label]),
    );
    const fromVector = Object.fromEntries(
      vector.labels.map((l) => [l.key, l.label]),
    );
    expect(fromCopy).toEqual(fromVector);
  });

  it("resolves each pinned key to its exact label through titleCopyOf", () => {
    for (const { key, label } of vector.labels) {
      expect(titleCopyOf(key)?.label).toBe(label);
    }
  });
});

describe("titleCards (the wire's awards become the section's cards)", () => {
  it("renders names, claims, and evidence for a two-solver payload, in wire (ladder-rank) order", () => {
    const cards = titleCards(
      [award("u-mara", "saboteur", 7), award("me", "workhorse", 42)],
      members,
      "me",
      roster,
    );
    expect(cards).toEqual([
      {
        userId: "u-mara",
        name: "Mara",
        color: "#red-resolved",
        label: Copy.titles.saboteur.label,
        detail: Copy.titles.saboteur.detail({ count: 7 }),
      },
      {
        userId: "me",
        name: Copy.room.you, // self resolves to room.you, the legend's own rule
        color: "#indigo-resolved",
        label: Copy.titles.workhorse.label,
        detail: Copy.titles.workhorse.detail({ count: 42 }),
      },
    ]);
  });

  it("skips an unknown title key without crashing (PROTOCOL §12: a client MUST ignore an unknown key)", () => {
    // A newer server's ladder grew (a hypothetical future rung; the marathoner landed
    // with the D29 fast-follow, so it no longer works as the example): the older client
    // drops the award and keeps the rest, never a crash and never a placeholder card.
    const cards = titleCards(
      [
        award("u-owl", "night-owl", 5),
        award("me", "workhorse", 12),
        award("u-jia", "not-a-title", null),
      ],
      members,
      null,
      roster,
    );
    expect(cards.map((c) => c.userId)).toEqual(["me"]);
  });

  it("a hostile key can never reach the copy record's prototype (constructor is not a title)", () => {
    expect(titleCopyOf("constructor")).toBeNull();
    expect(titleCopyOf("hasOwnProperty")).toBeNull();
    expect(
      titleCards([award("u-mara", "constructor", 1)], members, null, roster),
    ).toEqual([]);
  });

  it("an empty titles array yields no cards, so the panel renders no section (the solo rule)", () => {
    expect(titleCards([], members, "me", roster)).toEqual([]);
  });

  it("falls back for a departed member: analysis.unknownSolver and a null color, never a crash", () => {
    const cards = titleCards(
      [award("u-gone", "bullseye", 9)],
      members,
      "me",
      roster,
    );
    expect(cards).toEqual([
      {
        userId: "u-gone",
        name: Copy.analysis.unknownSolver,
        color: null, // the panel's Dot renders neutral sand for a null color
        label: Copy.titles.bullseye.label,
        detail: Copy.titles.bullseye.detail({ count: 9 }),
      },
    ]);
  });
});

// The map from a title and its evidence to its words, written out here per wire key so a mapping
// slip (a wrong key, a dropped arg, seconds read as a count) fails, and a ladder rung with no row
// here fails the coverage check below.
const T = Copy.titles;
const SPRINT_SECONDS = 30; // BURST_WINDOW_MS / 1000, the engine constant
const count =
  (message: (args: { count: number }) => string) =>
  (e: number | null): string | null =>
    e === null ? null : message({ count: e });
const time =
  (message: (args: { time: string }) => string) =>
  (e: number | null): string | null =>
    e === null ? null : message({ time: formatMSS(e) });
const expected: Record<
  TitleKey,
  { label: string; detail: (e: number | null) => string | null }
> = {
  saboteur: { label: T.saboteur.label, detail: count(T.saboteur.detail) },
  "one-hit-wonder": {
    label: T.oneHitWonder.label,
    detail: () => T.oneHitWonder.detail,
  },
  "ice-breaker": {
    label: T.iceBreaker.label,
    detail: time(T.iceBreaker.detail),
  },
  bullseye: { label: T.bullseye.label, detail: count(T.bullseye.detail) },
  headliner: { label: T.headliner.label, detail: count(T.headliner.detail) },
  sprinter: {
    label: T.sprinter.label,
    detail: (e) =>
      e === null
        ? null
        : T.sprinter.detail({ count: e, seconds: SPRINT_SECONDS }),
  },
  meddler: { label: T.meddler.label, detail: count(T.meddler.detail) },
  marathoner: {
    label: T.marathoner.label,
    detail: (e) =>
      e === null
        ? null
        : e === 2
          ? T.marathoner.detailBoth
          : T.marathoner.detail({ count: e }),
  },
  "quick-starter": {
    label: T.quickStarter.label,
    detail: count(T.quickStarter.detail),
  },
  closer: { label: T.closer.label, detail: count(T.closer.detail) },
  specialist: {
    label: T.specialist.label,
    detail: count(T.specialist.detail),
  },
  "long-hauler": {
    label: T.longHauler.label,
    detail: time(T.longHauler.detail),
  },
  wanderer: { label: T.wanderer.label, detail: () => T.wanderer.detail },
  scribbler: { label: T.scribbler.label, detail: count(T.scribbler.detail) },
  collector: { label: T.collector.label, detail: count(T.collector.detail) },
  workhorse: { label: T.workhorse.label, detail: count(T.workhorse.detail) },
};

describe("every title maps to its own catalog message (TITLES.md ladder; copy/titles.yaml)", () => {
  it("covers every rung of the pinned ladder, and nothing else", () => {
    const ladder = TITLE_LADDER.map((r) => r.key).sort();
    expect(Object.keys(TITLE_COPY).sort()).toEqual(ladder);
    expect(Object.keys(expected).sort()).toEqual(ladder);
  });

  for (const rung of TITLE_LADDER)
    it(`maps ${rung.key} to its label and detail at every evidence`, () => {
      const copy = titleCopyOf(rung.key);
      const want = expected[rung.key];
      expect(copy?.label).toBe(want.label);
      for (const e of [null, 0, 1, 2, 3, 42, 240, 1572, 3725])
        expect(copy?.detail(e), `${rung.key} at ${e}`).toBe(want.detail(e));
    });

  it("a no-evidence rung carries its fixed line; an evidence rung drops a missing number", () => {
    for (const rung of TITLE_LADDER) {
      const line = titleCopyOf(rung.key)!.detail(null);
      if (rung.evidence === null) expect(line, rung.key).not.toBeNull();
      else expect(line, rung.key).toBeNull();
    }
  });

  it("the sprinter's window is the shared engine constant (BURST_WINDOW_MS), never a hand-typed 30", () => {
    expect(TITLE_COPY.sprinter.detail(9)).toBe(
      T.sprinter.detail({ count: 9, seconds: BURST_WINDOW_MS / 1000 }),
    );
  });

  it("the marathoner's two sittings is its own message, not an exact-value branch of the plural", () => {
    expect(TITLE_COPY.marathoner.detail(2)).toBe(T.marathoner.detailBoth);
    expect(TITLE_COPY.marathoner.detail(3)).toBe(
      T.marathoner.detail({ count: 3 }),
    );
  });

  it("a numeric rung with a missing number still renders its card: label and name, no detail line", () => {
    const cards = titleCards(
      [award("u-mara", "saboteur", null)],
      members,
      null,
      roster,
    );
    expect(cards[0]?.detail).toBeNull();
    expect(cards[0]?.label).toBe(T.saboteur.label);
  });
});
