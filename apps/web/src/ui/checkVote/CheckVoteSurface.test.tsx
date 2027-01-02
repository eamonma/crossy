// The vote surface as static markup (react-dom/server, node env, the GameToolbar.test pattern): what
// the Proscenium OFFERS is the contract. The verbs show only to a not-yet-voted elector; the
// proposer and observers see chips but no verbs; the resolution and the proposer-only tally render
// as specified (the UX spec). Every word is the catalog's (copy/check.yaml). Radix state is not
// exercised here.
import { Copy } from "@crossy/copy/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CheckVoteSurface, Proscenium } from "./CheckVoteSurface";
import { VoteChips } from "./VoteChips";
import type { CheckVoteView } from "./useCheckVote";
import type { ElectorChip } from "./voteView";

// A stand-in for check.vote.proposal, so a test can move the name the way a translation might.
const proposal = vi.hoisted(() => ({
  fake: null as null | ((args: { name: string }) => string),
}));
vi.mock("@crossy/copy/web", async (orig) => {
  const m = await orig<typeof import("@crossy/copy/web")>();
  const real = m.Copy.check.vote.proposal;
  const vote = {
    ...m.Copy.check.vote,
    proposal: (args: { name: string }) => (proposal.fake ?? real)(args),
  };
  return { Copy: { ...m.Copy, check: { ...m.Copy.check, vote } } };
});
afterEach(() => {
  proposal.fake = null;
});

/** A desk's and a phone's, which the page has one of. */
const Surfaces = (of: { view: CheckVoteView }) => (
  <>
    {of.view.active && <Proscenium {...of} />}
    <CheckVoteSurface {...of} />
  </>
);

const chips: ElectorChip[] = [
  {
    userId: "u1",
    name: "Ana",
    initial: "A",
    avatarUrl: null,
    color: "#6F66D4",
    side: "check",
    isSelf: false,
    isProposer: true,
  },
  {
    userId: "u2",
    name: "Bo",
    initial: "B",
    avatarUrl: null,
    color: "#DE5722",
    side: "undecided",
    isSelf: true,
    isProposer: false,
  },
];

function view(o: Partial<CheckVoteView> = {}): CheckVoteView {
  return {
    active: true,
    phase: "open",
    vote: null,
    role: "elector",
    chips,
    proposal: { self: false, name: "Ana" },
    proposalText: Copy.check.vote.proposal({ name: "Ana" }),
    showVerbs: true,
    pending: false,
    verbsDisabled: false,
    onApprove: () => {},
    onReject: () => {},
    resolutionText: null,
    tallyText: null,
    wash: null,
    revealedWrongCells: null,
    ariaMessage: Copy.check.vote.proposal({ name: "Ana" }),
    reducedMotion: true,
    ...o,
  };
}

/** The proposal line's spans, in order, as [class, text] for each leaf span. */
function proposalSpans(html: string): [string, string][] {
  const desktop = html.split('class="vote-surface-enter')[1] ?? "";
  const line =
    /<span class="flex min-w-0 shrink items-baseline[^"]*">(.*?)<\/span><\/span>/.exec(
      desktop,
    );
  return [
    ...(line?.[1] ?? "")
      .concat("</span>")
      .matchAll(/<span class="([^"]*)">([^<]*)<\/span>/g),
  ].map((m) => [m[1] ?? "", m[2] ?? ""]);
}

describe("the Proscenium offers the ballot to a not-yet-voted elector (the UX spec beat 2)", () => {
  it("renders the proposal line, chips, and both verbs", () => {
    const html = renderToStaticMarkup(<Surfaces view={view()} />);
    expect(html).toContain(Copy.check.vote.proposal({ name: "Ana" }));
    expect(html).toContain(Copy.check.vote.checkIt);
    expect(html).toContain(Copy.check.vote.keepSolving);
  });

  it("INV-10 the Check verb carries the primary button's own white label, no local ink", () => {
    // The white-on-solid floor is held in tokens.test.ts; a local color here would bypass it.
    const html = renderToStaticMarkup(<Surfaces view={view()} />);
    const buttons = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)];
    const checks = buttons.filter(
      ([, , text]) => text === Copy.check.vote.checkIt,
    );
    expect(checks.length).toBeGreaterThan(0);
    for (const [, attrs] of checks) {
      expect(attrs).toContain("text-primary-foreground");
      expect(attrs).not.toMatch(/style="[^"]*color/);
    }
  });

  it("truncates only the NAME span, never the verb phrase (Wave 15.7)", () => {
    const html = renderToStaticMarkup(
      <Surfaces
        view={view({
          proposal: { self: false, name: "A very long teammate name here" },
        })}
      />,
    );
    // The name rides its own truncate span; the rest of the message is a separate, un-truncated
    // span so a long name can never swallow it.
    const spans = proposalSpans(html);
    const name = spans.find(([, t]) => t === "A very long teammate name here");
    expect(name?.[0]).toContain("max-w-[14ch] truncate");
    const rest = spans.filter(([, t]) => t !== name?.[1]);
    expect(rest.length).toBeGreaterThan(0);
    for (const [cls] of rest) {
      expect(cls).toContain("whitespace-nowrap");
      expect(cls).not.toContain("truncate");
    }
  });

  it("the mobile strip hides the words around the name below sm, never the name (U1, U8)", () => {
    const html = renderToStaticMarkup(<Surfaces view={view()} />);
    const strip = html.split('class="vote-surface-enter md:hidden')[1] ?? "";
    expect(strip).toContain(
      '<span class="min-w-0 max-w-[14ch] truncate">Ana</span>',
    );
    expect(strip).toMatch(/class="[^"]*hidden sm:inline[^"]*">[^<]+<\/span>/);
  });

  it("follows the message when a translation moves the name last", () => {
    proposal.fake = ({ name }) => `Asked by ${name}`;
    const spans = proposalSpans(
      renderToStaticMarkup(<Surfaces view={view()} />),
    );
    expect(spans.map(([, t]) => t)).toEqual(["Asked by", "Ana"]);
    expect(spans[1]?.[0]).toContain("truncate");
  });

  it("follows the message when a translation moves the name first", () => {
    proposal.fake = ({ name }) => `${name}, asked to check`;
    const spans = proposalSpans(
      renderToStaticMarkup(<Surfaces view={view()} />),
    );
    expect(spans.map(([, t]) => t)).toEqual(["Ana", ", asked to check"]);
  });

  it("renders a name holding the split marker intact, as text in its own span", () => {
    const name = "Ana\u00000\u0000Bo";
    const html = renderToStaticMarkup(
      <Surfaces view={view({ proposal: { self: false, name } })} />,
    );
    expect(proposalSpans(html).map(([, t]) => t)).toContain(name);
  });

  it("an unknown asker reads check.vote.proposalUnknown as one line", () => {
    const html = renderToStaticMarkup(
      <Surfaces view={view({ proposal: { self: false, name: null } })} />,
    );
    expect(html).toContain(
      `truncate font-medium text-text text-ui">${Copy.check.vote.proposalUnknown}</span>`,
    );
  });

  it("the proposer sees check.vote.waiting and NO verbs (owner ruling, no self-echo)", () => {
    const html = renderToStaticMarkup(
      <Surfaces
        view={view({
          role: "proposer",
          showVerbs: false,
          proposal: { self: true },
          proposalText: Copy.check.vote.waiting,
          // The live region mirrors the corrected line, never the self-echo (owner ruling).
          ariaMessage: Copy.check.vote.waiting,
        })}
      />,
    );
    expect(html).toContain(Copy.check.vote.waiting);
    expect(html).not.toContain(Copy.check.vote.proposal({ name: "Ana" }));
    expect(html).not.toContain(Copy.check.vote.checkIt);
    expect(html).not.toContain(Copy.check.vote.keepSolving);
  });

  it("an observer (late joiner / spectator) sees the surface read-only, no verbs", () => {
    const html = renderToStaticMarkup(
      <Surfaces view={view({ role: "observer", showVerbs: false })} />,
    );
    expect(html).not.toContain(Copy.check.vote.checkIt);
  });

  it("a ballot in flight keeps the verbs mounted but disabled in place (no unmount slide)", () => {
    const html = renderToStaticMarkup(
      <Surfaces
        view={view({ showVerbs: true, pending: true, verbsDisabled: true })}
      />,
    );
    // The verbs stay so the block never unmounts mid-click; they are disabled, not gone.
    expect(html).toContain(Copy.check.vote.checkIt);
    expect(html).toContain(Copy.check.vote.keepSolving);
    expect(html).toContain("disabled");
  });

  it("a locally-expired-but-unclosed vote disables the verbs (no live verb on a lapsed vote)", () => {
    const html = renderToStaticMarkup(
      <Surfaces view={view({ verbsDisabled: true })} />,
    );
    expect(html).toContain(Copy.check.vote.checkIt);
    expect(html).toContain("disabled");
  });
});

describe("resolution and recess (beats 4-5)", () => {
  it("the passed reveal shows its resolution line, no verbs", () => {
    const checking = renderToStaticMarkup(
      <Surfaces
        view={view({
          phase: "revealing",
          showVerbs: false,
          resolutionText: Copy.check.vote.checking,
        })}
      />,
    );
    expect(checking).toContain(Copy.check.vote.checking);
    expect(checking).not.toContain(Copy.check.vote.checkIt);
  });

  it("a failed recess shows the calm line, and the proposer-only tally when present", () => {
    const line = Copy.check.vote.closed({ reason: "rejected" });
    const tally = Copy.check.vote.tally({ approvals: 1, needed: 2 });
    const html = renderToStaticMarkup(
      <Surfaces
        view={view({
          phase: "recess",
          showVerbs: false,
          resolutionText: line,
          tallyText: tally,
        })}
      />,
    );
    expect(html).toContain(line);
    expect(html).toContain(tally);
  });

  it("renders nothing but the live region when inactive", () => {
    const html = renderToStaticMarkup(
      <Surfaces view={view({ active: false })} />,
    );
    expect(html).not.toContain(Copy.check.vote.checkIt);
    expect(html).not.toContain("Ana");
  });
});

describe("VoteChips collapse to an avatar stack beyond the strip cap (Wave 15.7 mobile)", () => {
  function manyChips(n: number): ElectorChip[] {
    return Array.from({ length: n }, (_, i) => ({
      userId: `u${i}`,
      name: `Name ${i}`,
      initial: String.fromCharCode(65 + i),
      avatarUrl: null,
      color: "#6F66D4",
      side: "undecided" as const,
      isSelf: false,
      isProposer: i === 0,
    }));
  }

  it("shows every chip when under the cap", () => {
    const html = renderToStaticMarkup(
      <VoteChips chips={manyChips(3)} max={3} />,
    );
    expect(html).not.toMatch(/\+\d/);
  });

  it("collapses to a room.overflow bubble beyond the cap, keeping the count honest", () => {
    const html = renderToStaticMarkup(
      <VoteChips chips={manyChips(7)} max={3} />,
    );
    // 7 electors, cap 3: two avatars plus a bubble for the 5 hidden, so the verbs never get pushed
    // off.
    expect(html).toContain(Copy.room.overflow({ count: 5 }));
    expect(html).toContain(
      `title="${Copy.check.vote.chip.more({ count: 5 })}"`,
    );
  });

  it("titles the proposer's face with check.vote.chip.proposer", () => {
    const html = renderToStaticMarkup(<VoteChips chips={manyChips(2)} />);
    expect(html).toContain(
      `title="${Copy.check.vote.chip.proposer({ name: "Name 0" })}"`,
    );
    expect(html).toContain('title="Name 1"');
  });

  it("uncapped (desktop) renders the full row with no overflow bubble", () => {
    const html = renderToStaticMarkup(<VoteChips chips={manyChips(9)} />);
    expect(html).not.toMatch(/\+\d/);
  });
});
