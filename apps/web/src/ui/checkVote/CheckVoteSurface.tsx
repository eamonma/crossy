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
import type { ReactNode } from "react";
import { FirstThatFits } from "../FirstThatFits";
import { NamedLine } from "../NamedLine";
import { TrayCard } from "../TrayCard";
import type { CheckVoteView } from "./useCheckVote";
import { VoteChips } from "./VoteChips";
import { identityColor } from "../identityRoster";
import { useTheme } from "../useTheme";
import { PersonAvatar } from "../PersonAvatar";
import { Button } from "@/components/ui/button";

/** Where the faces are more than their place holds, one and how many more. */
const FOLDED = 2;

function ProposerAvatar({ view }: { view: CheckVoteView }) {
  const isDark = useTheme().theme === "dark";
  const proposer = view.chips.find((c) => c.isProposer);
  if (proposer === undefined) return null;
  const color = identityColor(proposer.color, isDark);
  return (
    <PersonAvatar
      className="shrink-0 ring-2 ring-panel"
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
      className={`flex flex-wrap items-center justify-end gap-2 transition-opacity duration-200 motion-reduce:transition-none ${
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

/** Who asks for the check, who has answered, and the two answers, which are always whole. The words get shorter
 * before anything touches or is cut (ui/FirstThatFits.tsx): first the sentence, then the faces fold, and then they
 * go, and only a name too long for what is left is cut. The proposer sees check.vote.waiting with no self-echo
 * (owner ruling). */
function Ballot({ view, size }: { view: CheckVoteView; size: "sm" | "xs" }) {
  const { proposal } = view;
  const look = `font-medium text-text ${size === "xs" ? "text-caption" : "text-ui"}`;
  const whole = (
    <span className={`shrink-0 whitespace-nowrap ${look}`}>
      {proposalLine(proposal)}
    </span>
  );
  const name = proposal.self ? null : (proposal.name ?? Copy.common.someone);
  const named = (format: (args: { name: string }) => string, cut = false) =>
    name === null ? (
      whole
    ) : (
      <NamedLine
        format={format}
        name={name}
        cut={cut}
        className={look}
        quiet="text-text-muted"
      />
    );
  const alone = (args: { name: string }): string => args.name;
  const faces = <VoteChips chips={view.chips} />;
  const folded = <VoteChips chips={view.chips} max={FOLDED} />;
  const said = (
    words: ReactNode,
    beside?: ReactNode,
    { withFace = false, cut = false } = {},
  ) => (
    <div className="flex items-center gap-4 px-0.5 py-1">
      <div
        className={`flex items-center gap-2 ${cut ? "min-w-0" : "shrink-0"}`}
      >
        {withFace && <ProposerAvatar view={view} />}
        {words}
      </div>
      {beside !== undefined && <div className="ml-auto shrink-0">{beside}</div>}
    </div>
  );
  return (
    <>
      {/* At the largest text a phone's answers have a line of their own. */}
      <FirstThatFits className="min-w-9">
        {said(
          proposal.self || proposal.name === null
            ? whole
            : named(Copy.check.vote.proposal),
          faces,
          { withFace: true },
        )}
        {said(named(Copy.check.vote.proposalShort), faces, { withFace: true })}
        {said(named(alone), faces)}
        {said(named(alone), folded)}
        {said(named(alone))}
        {said(named(alone, true), undefined, { cut: true })}
      </FirstThatFits>
      {view.showVerbs && <Verbs view={view} size={size} />}
    </>
  );
}

/** The Proscenium: over the reactions of the solve page's frame (solveLayout/SolveFrame.tsx), as wide as their
 * row. */
export function Proscenium({ view }: { view: CheckVoteView }) {
  return (
    <TrayCard className="vote-surface-enter max-w-3xl gap-4 px-3">
      {view.phase === "open" ? (
        <Ballot view={view} size="sm" />
      ) : (
        <Resolution view={view} />
      )}
    </TrayCard>
  );
}

// The strip is as tall as the clue bar's one line, open or resolved, so nothing under it moves a second time.
const STRIP_MIN_H = "min-h-[calc(1.75rem+0.75rem+1px)]";

function VoteStrip({ view }: { view: CheckVoteView }) {
  return (
    <div
      className={`vote-surface-enter md:hidden flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 border-b border-dashed border-border-dashed bg-panel ${STRIP_MIN_H}`}
    >
      {view.phase === "open" ? (
        <Ballot view={view} size="xs" />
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
