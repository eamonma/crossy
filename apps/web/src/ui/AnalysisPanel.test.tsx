// The Analysis legend's isolation contract as rendered markup (react-dom/server runs clean under
// the node test environment; no jsdom, the GameToolbar.test.tsx idiom): with isolation wired each
// legend row is a REAL toggle button (keyboard operable for free) carrying aria-pressed, and the
// pressed row is exactly the isolated solver. Without the wiring the legend stays the plain rows
// it always was, so a panel with no mosaic to drive renders byte-identical to before. The toggle
// arithmetic itself (tap isolates, same tap clears, another tap switches) lives in
// mosaicIsolation.test.ts; this covers the row's rendered contract.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisPanel, AnalysisPanelPlaceholder } from "./AnalysisPanel";
import type { AnalysisResponse } from "./completionAttribution";
import type { StackMember } from "./primitives";

const bundle: AnalysisResponse = {
  owners: { 0: "u-1", 1: "u-2", 2: "u-1" },
  momentum: {
    durationSeconds: 90,
    samples: Array.from({ length: 40 }, () => 0.5),
  },
  moments: { firstToFall: null, lastSquare: null, turningPoint: null },
  sequence: [],
  titles: [],
};

function member(userId: string, name: string, color: string): StackMember {
  return {
    userId,
    name,
    initial: name.slice(0, 1),
    avatarUrl: null,
    color,
    connected: true,
    role: "solver",
  };
}

const members = [
  member("u-1", "Ada", "#3e63dd"),
  member("u-2", "Brin", "#e5484d"),
];

/** Text as static markup escapes it, so a catalog line with an apostrophe still matches. */
const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

describe("the legend's isolation rows (owner ruling: tap a solver to spotlight their squares)", () => {
  it("renders each legend row as a toggle button with aria-pressed when isolation is wired", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
        isolation={{ isolatedId: null, onToggle: () => {} }}
      />,
    );
    // Two owning solvers, two rows, both unpressed while nothing is isolated.
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(2);
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("presses exactly the isolated solver's row (quiet selected state, the same row a tap clears)", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
        isolation={{ isolatedId: "u-2", onToggle: () => {} }}
      />,
    );
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1);
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(1);
    // The pressed button is Brin's: the true row carries the name.
    const pressed = /<button[^>]*aria-pressed="true"[^>]*>.*?<\/button>/.exec(
      html,
    );
    expect(pressed?.[0]).toContain("Brin");
  });

  it("self-isolation is just your own row: the self row (room.you) is the pressed one", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId="u-1"
        idBase="t"
        isolation={{ isolatedId: "u-1", onToggle: () => {} }}
      />,
    );
    const pressed = /<button[^>]*aria-pressed="true"[^>]*>.*?<\/button>/.exec(
      html,
    );
    expect(pressed?.[0]).toContain(Copy.room.you);
  });

  it("without isolation wiring the legend keeps its plain rows (no buttons, no aria-pressed)", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    expect(html).not.toContain("aria-pressed");
  });
});

describe("the ribbon's label (ANALYSIS.md names the projection Momentum; iOS and Android print it)", () => {
  it("labels the ribbon with analysis.section.momentum, the key the other clients read", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    expect(html).toContain(`>${Copy.analysis.section.momentum}<`);
  });
});

describe("the ribbon's caption follows what the ribbon draws (the phones' condition)", () => {
  const turningPoint = { stallSeconds: 20, breakSeconds: 60, burst: 4 };
  const render = (b: AnalysisResponse, replay = false): string =>
    renderToStaticMarkup(
      <AnalysisPanel
        bundle={b}
        members={members}
        selfId={null}
        idBase="t"
        replay={
          replay
            ? {
                time: null,
                playing: false,
                durationSeconds: 90,
                onToggle: () => {},
                onSeek: () => {},
              }
            : undefined
        }
      />,
    );
  const pause = esc(Copy.analysis.momentum.captionPause);
  const plain = esc(Copy.analysis.momentum.caption);

  it("captions the pause when a turning point is drawn", () => {
    const html = render({
      ...bundle,
      moments: { ...bundle.moments, turningPoint },
    });
    expect(html).toContain(pause);
    expect(html).not.toContain(plain);
  });

  it("captions the plain ribbon when there is no turning point", () => {
    const html = render(bundle);
    expect(html).toContain(plain);
    expect(html).not.toContain(pause);
  });

  it("captions a flat ribbon plainly even when the wire carries a turning point (no marker is drawn)", () => {
    const html = render({
      ...bundle,
      momentum: {
        durationSeconds: 0,
        samples: bundle.momentum.samples.map(() => 0),
      },
      moments: { ...bundle.moments, turningPoint },
    });
    expect(html).toContain(plain);
    expect(html).not.toContain(pause);
  });

  it("adds analysis.replay.hint after the caption only where the ribbon can replay", () => {
    const hint = esc(Copy.analysis.replay.hint);
    const withReplay = render(bundle, true);
    expect(withReplay.indexOf(hint)).toBeGreaterThan(withReplay.indexOf(plain));
    expect(withReplay).toContain(`${hint}</p>`);
    const without = render(bundle);
    expect(without).toContain(`${plain}</p>`);
    expect(without).not.toContain(hint);
  });
});

describe("the eyebrow says who solved: completion.solved's company (one solver is solo)", () => {
  const solo = esc(Copy.completion.solved({ company: "solo" }));
  const together = esc(Copy.completion.solved({ company: "together" }));
  const eyebrow = (html: string): string | undefined =>
    /<span[^>]*text-gold-11[^>]*>(.*?)<\/span>/.exec(html)?.[1];

  it("reads solo once the bundle shows one person solved every square", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={{ ...bundle, owners: { 0: "u-1", 1: "u-1", 2: "u-1" } }}
        members={members}
        selfId="u-1"
        idBase="t"
      />,
    );
    expect(eyebrow(html)).toBe(solo);
  });

  it("reads together when several people solved squares, whoever else was in the room", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId="u-1"
        idBase="t"
      />,
    );
    expect(eyebrow(html)).toBe(together);
  });

  it("before the bundle loads, reads the frozen stats' writer count, together while unknown", () => {
    const placeholder = (participantCount: number | null): string =>
      renderToStaticMarkup(
        <AnalysisPanelPlaceholder
          state="loading"
          participantCount={participantCount}
        />,
      );
    expect(eyebrow(placeholder(1))).toBe(solo);
    expect(eyebrow(placeholder(3))).toBe(together);
    expect(eyebrow(placeholder(null))).toBe(together);
  });

  it("says analysis.loading while loading and analysis.unavailable when absent", () => {
    expect(
      renderToStaticMarkup(
        <AnalysisPanelPlaceholder state="loading" participantCount={null} />,
      ),
    ).toContain(esc(Copy.analysis.loading));
    expect(
      renderToStaticMarkup(
        <AnalysisPanelPlaceholder state="absent" participantCount={null} />,
      ),
    ).toContain(esc(Copy.analysis.unavailable));
  });
});

describe("the Time stat's sittings context (D29: count is context at 2+, never a second stat)", () => {
  it("renders the quiet 'N sittings' context under the time when the room sat down twice", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={{
          ...bundle,
          sittings: {
            count: 2,
            spans: [
              { startSeconds: 0, endSeconds: 45 },
              { startSeconds: 45, endSeconds: 90 },
            ],
            wallSeconds: 29160,
          },
        }}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    expect(html).toContain(Copy.analysis.stats.sittings({ count: 2 }));
    // Wall clock is flavor only, never a competing stat: the old 8:06:00 span appears nowhere.
    expect(html).not.toContain("8:06:00");
  });

  it("renders no suffix for a single sitting: markup identical to a bundle without the field", () => {
    const single = renderToStaticMarkup(
      <AnalysisPanel
        bundle={{
          ...bundle,
          sittings: {
            count: 1,
            spans: [{ startSeconds: 0, endSeconds: 90 }],
            wallSeconds: 90,
          },
        }}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    const absent = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    expect(single).toBe(absent);
    expect(single).not.toContain(Copy.analysis.stats.sittings({ count: 1 }));
  });
});

describe("the header's Share card action (SHARE.md wave S1: only against a ready bundle)", () => {
  const share = {
    bundle,
    members: members.map((m) => ({
      userId: m.userId,
      name: m.name,
      color: m.color,
    })),
    cols: 2,
    rows: 2,
    blocks: [],
    personalities: [],
    puzzleTitle: null,
    puzzleAuthor: null,
    roomName: null,
    gameId: "g-1",
  };

  it("renders the Share card button in the header when the caller wires share", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
        share={share}
      />,
    );
    expect(html).toContain(Copy.share.card.action);
  });

  it("renders no share action when the caller passes none (the demo, an absent bundle)", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    expect(html).not.toContain(Copy.share.card.action);
  });

  it("renders Copy share link in the header when the caller wires the mint (SHARE.md wave S2)", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
        share={share}
        onCopyShareLink={() => Promise.resolve("https://crossy.ing/s/abc")}
      />,
    );
    expect(html).toContain(Copy.share.link.copy);
  });

  it("omits Copy share link when the mint is not wired", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
        share={share}
      />,
    );
    expect(html).not.toContain(Copy.share.link.copy);
  });
});

describe("the stat trio reads analysis.stats.* (active time is the headline, D29)", () => {
  it("labels time, solvers and squares from the catalog, in that order", () => {
    const html = renderToStaticMarkup(
      <AnalysisPanel
        bundle={bundle}
        members={members}
        selfId={null}
        idBase="t"
      />,
    );
    const labels = [...html.matchAll(/<dt>.*?>([^<]+)<\/span><\/dt>/g)].map(
      (m) => m[1],
    );
    expect(labels).toEqual([
      Copy.analysis.stats.time,
      Copy.analysis.stats.solvers,
      Copy.analysis.stats.squares,
    ]);
  });
});
