// The vote surface (the UX spec, beats 2-5), which never takes the clue's place (design/solve/ASKING.md
// A27). In the solve page's frame it lies over the reactions, where a call's line does, and the reactions
// are back on close. On a phone it is a slim strip over the clue bar. One store, one set of copy; the two
// differ only in density.
//
// Input discipline (the UX spec): the verbs are keyboard-reachable buttons but focus is NEVER stolen
// (nothing here calls .focus()), so a solver typing into the grid loses no keystroke when the vote
// opens. The lifecycle is announced through a polite aria-live region, so the state a screen reader
// hears is this text. No clock renders (Wave 15.11): the chips settling are the vote's only live
// signal, and expiry reads as the calm "The vote lapsed" line.
import { Copy } from "@crossy/copy/web";
import { proposalLine } from "./voteView";
import type { ProposalSubject } from "./voteView";
import { richParts } from "../richText";
import type { CheckVoteView } from "./useCheckVote";
import { VoteChips } from "./VoteChips";
import { identityColor } from "../identityRoster";
import { useTheme } from "../useTheme";
import { PersonAvatar } from "../PersonAvatar";
import { Button } from "@/components/ui/button";

// The strip caps the chip row so the verbs are never pushed off a 390px screen (U8 mobile; the verb
// must never be unreachable). Over the reactions of a desk there is room to show every face.
const STRIP_CHIP_CAP = 3;

/** The proposal line. One message, check.vote.proposal, split at the name (richText.ts): the NAME
 * rides its own truncate span; the words around it are separate, un-truncated spans, so a long name
 * can never swallow the verb (Wave 15.7), wherever a translation puts it. The proposer sees
 * check.vote.waiting with no self-echo (owner ruling), and an unknown asker the whole
 * check.vote.proposalUnknown sentence, each one truncating line. Where it is narrow the words around the name
 * go, keeping the name and the chips and verbs on one line: `dense`, the phone's strip, below `sm`, and else
 * in a place under 32rem. */
function ProposalLine({
  proposal,
  dense,
}: {
  proposal: ProposalSubject;
  dense: boolean;
}) {
  const nameSize = dense ? "text-caption" : "text-ui";
  if (proposal.self || proposal.name === null) {
    return (
      <span
        className={`min-w-0 shrink truncate font-medium text-text ${nameSize}`}
      >
        {proposalLine(proposal)}
      </span>
    );
  }
  const name = proposal.name;
  return (
    <span
      className={`flex min-w-0 shrink items-baseline gap-1 font-medium text-text ${nameSize}`}
    >
      {richParts(Copy.check.vote.proposal, ["name"]).map((part, i) =>
        "arg" in part ? (
          <span key="name" className="min-w-0 max-w-[14ch] truncate">
            {name}
          </span>
        ) : (
          // The flex gap spaces the pieces, so the text's own edge spaces go.
          <span
            key={i}
            className={`shrink-0 whitespace-nowrap text-text-muted hidden ${dense ? "sm:inline" : "@lg:inline"}`}
          >
            {part.text.trim()}
          </span>
        ),
      )}
    </span>
  );
}

function ProposerAvatar({ view }: { view: CheckVoteView }) {
  const isDark = useTheme().theme === "dark";
  const proposer = view.chips.find((c) => c.isProposer);
  if (proposer === undefined) return null;
  const color = identityColor(proposer.color, isDark);
  return (
    <PersonAvatar
      className="hidden shrink-0 ring-2 ring-panel @lg:inline-flex"
      initial={proposer.initial}
      avatarUrl={proposer.avatarUrl}
      color={color}
      isDark={isDark}
    />
  );
}

/** The verb pair. "Check puzzle" is visually primary; both are substantial and keyboard-reachable. On a
 * cast the pair disables and fades IN PLACE (it never unmounts mid-click, which slid the chips), and
 * a locally-expired vote disables the verbs so a live verb never sits on an invisible ring (both via
 * `view.verbsDisabled`). The Check label rides a dark ink on the gold fill for AA (Wave 15.7). */
function Verbs({ view, size }: { view: CheckVoteView; size: "sm" | "xs" }) {
  return (
    <div
      className={`flex shrink-0 items-center gap-2 transition-opacity duration-200 motion-reduce:transition-none ${
        view.verbsDisabled ? "opacity-60" : ""
      }`}
    >
      <Button
        variant="secondary"
        size={size}
        disabled={view.verbsDisabled}
        onClick={view.onReject}
      >
        {Copy.check.vote.keepSolving}
      </Button>
      <Button
        variant="default"
        size={size}
        disabled={view.verbsDisabled}
        onClick={view.onApprove}
      >
        {Copy.check.vote.checkIt}
      </Button>
    </div>
  );
}

/** The resolution / recess text, and the proposer-only failed tally beneath it. */
function Resolution({ view }: { view: CheckVoteView }) {
  return (
    <div className="flex min-w-0 flex-1 items-baseline justify-center gap-2">
      <span className="truncate text-ui font-medium text-text">
        {view.resolutionText}
      </span>
      {view.tallyText !== null && (
        <span className="shrink-0 text-caption text-text-subtle tabular-nums">
          {view.tallyText}
        </span>
      )}
    </div>
  );
}

/** The Proscenium: over the reactions of the solve page's frame (solveLayout/SolveFrame.tsx), as wide as their
 * row. */
export function Proscenium({ view }: { view: CheckVoteView }) {
  return (
    <div className="@container w-full max-w-3xl">
      <div className="vote-surface-enter pointer-events-auto flex h-10.5 items-center gap-3 rounded-3 border border-border bg-panel px-3 shadow-sm">
        {view.phase === "open" ? (
          <>
            <ProposerAvatar view={view} />
            <ProposalLine proposal={view.proposal} dense={false} />
            <div className="hidden min-w-0 flex-1 items-center justify-center @lg:flex">
              <VoteChips chips={view.chips} />
            </div>
            {/* Beside the board of a low window there is a phone's width, and a phone's faces. */}
            <div className="ml-auto shrink-0 @lg:hidden">
              <VoteChips chips={view.chips} max={STRIP_CHIP_CAP} />
            </div>
            {view.showVerbs && <Verbs view={view} size="sm" />}
          </>
        ) : (
          <Resolution view={view} />
        )}
      </div>
    </div>
  );
}

// The strip is as tall as the clue bar's one line, open or resolved, so nothing under it moves a second time.
const STRIP_MIN_H = "min-h-[calc(1.75rem+0.75rem+1px)]";

function VoteStrip({ view }: { view: CheckVoteView }) {
  const open = view.phase === "open";
  return (
    <div
      className={`vote-surface-enter md:hidden flex items-center gap-2 px-3 py-1.5 border-b border-dashed border-border-dashed bg-panel ${STRIP_MIN_H}`}
    >
      {open ? (
        <>
          <ProposalLine proposal={view.proposal} dense />
          <div className="ml-auto shrink-0">
            <VoteChips chips={view.chips} max={STRIP_CHIP_CAP} />
          </div>
          {view.showVerbs && <Verbs view={view} size="xs" />}
        </>
      ) : (
        <Resolution view={view} />
      )}
    </div>
  );
}

/** The phone's strip, and the polite live region of both. */
export function CheckVoteSurface({ view }: { view: CheckVoteView }) {
  return (
    <>
      {/* It is there when idle too, so an announcement that lands as the surface withdraws is not dropped. */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {view.active && view.ariaMessage}
      </div>
      {view.active && <VoteStrip view={view} />}
    </>
  );
}
