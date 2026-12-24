// "Your plan" in Settings: the plan's name, and for each thing that is counted how many are left, when the
// count resets and a square for each. Asking for a puzzle puts the puzzle's own black squares in one, and
// pressing them opens its room.
import { useEffect } from "react";
import type { LimitUsage, Plan, UsedPuzzle } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Divider } from "../ui/primitives";
import { InlineError, Section } from "../ui/settings/layout";
import { Silhouette } from "../ui/Silhouette";
import { Deluxe, RingSquare } from "./Deluxe";
import { usePlan } from "./PlanProvider";
import type { PlanDesk } from "./PlanProvider";
import { sayEvery, sayLeft, sayReset, THINGS } from "./say";
import "./plan.css";

const P = Copy.plan;

/** With more than this in a window, squares are too many to take in, and a bar says as much. */
const SQUARES_MAX = 10;

/** There is something to show, or there may be once it is known. */
export const showsPlan = (desk: PlanDesk | null): desk is PlanDesk =>
  desk !== null && desk.usage?.limits.length !== 0;

export function PlanSection({
  onOpenGame,
}: {
  onOpenGame: (gameId: string) => void;
}) {
  const desk = usePlan();
  const usage = desk?.usage ?? null;
  // Whoever reads their plan here has no need of a card that says so.
  const close = desk?.card === true ? desk.closeCard : null;
  useEffect(() => close?.(), [close]);
  if (!showsPlan(desk)) return null;
  return (
    <Section id="plan" title={P.title}>
      {usage !== null ? (
        <>
          {usage.plan === "deluxe" ? (
            <Deluxe className="plan-name" />
          ) : (
            <div className="plan-name">{P.name[usage.plan]}</div>
          )}
          {usage.limits.map((limit, i) => (
            <div key={limit.name}>
              {i > 0 && <Divider />}
              <Left limit={limit} plan={usage.plan} onOpenGame={onOpenGame} />
            </div>
          ))}
        </>
      ) : desk.failed ? (
        <div className="flex flex-col items-start gap-3 py-4">
          <InlineError message={P.loadFailed} />
          <Button variant="secondary" onClick={() => void desk.refresh()}>
            {P.retry}
          </Button>
        </div>
      ) : (
        <Loading />
      )}
    </Section>
  );
}

function Left({
  limit,
  plan,
  onOpenGame,
}: {
  limit: LimitUsage;
  plan: Plan;
  onOpenGame: (gameId: string) => void;
}) {
  const { name, count, left, puzzles } = limit;
  return (
    <div className="py-4">
      <div className="flex items-baseline justify-between gap-3 text-body text-text">
        <span className="font-medium">{THINGS[name].name}</span>
        <span className="tabular-nums">{sayLeft(left)}</span>
      </div>
      <div className="mt-0.5 text-ui text-text-muted">
        {[sayEvery(limit), sayReset(limit.resetsAt)]
          .filter((part) => part !== null)
          .join(". ")}
      </div>
      {puzzles !== null && count <= SQUARES_MAX ? (
        <Places
          count={count}
          used={count - left}
          puzzles={puzzles}
          plan={plan}
          onOpenGame={onOpenGame}
        />
      ) : (
        <div className="plan-bar" aria-hidden>
          <div style={{ transform: `scaleX(${left / count})` }} />
        </div>
      )}
    </div>
  );
}

/** A run of squares, as in a grid: the puzzles, a black square for one that became none, and open ones. */
function Places({
  count,
  used,
  puzzles,
  plan,
  onOpenGame,
}: {
  count: number;
  used: number;
  puzzles: readonly UsedPuzzle[];
  plan: Plan;
  onOpenGame: (gameId: string) => void;
}) {
  // An account that nobody counted for a while can have more puzzles than places.
  const shown = puzzles.slice(-count);
  return (
    // A title says what its owner typed (ANALYTICS.md, "Slop").
    <ul className="plan-places ph-no-capture">
      {shown.map((puzzle) => (
        <li key={puzzle.gameId}>
          <Made puzzle={puzzle} onOpen={() => onOpenGame(puzzle.gameId)} />
        </li>
      ))}
      {Array.from({ length: count - shown.length }, (_, i) => (
        <li key={i} aria-hidden>
          {i < used - shown.length ? (
            <i data-used />
          ) : plan === "deluxe" ? (
            <RingSquare />
          ) : (
            <i />
          )}
        </li>
      ))}
    </ul>
  );
}

function Made({
  puzzle: { title, mask },
  onOpen,
}: {
  puzzle: UsedPuzzle;
  onOpen: () => void;
}) {
  const name =
    title ??
    Copy.puzzles.untitled({
      cols: mask[0]?.length ?? 0,
      rows: mask.length,
    });
  return (
    <button
      type="button"
      aria-label={P.openPuzzle({ title: name })}
      onClick={onOpen}
    >
      <Silhouette mask={mask} framed={false} />
      <span aria-hidden>{name}</span>
    </button>
  );
}

/** As tall as what comes, so nothing under it moves. */
function Loading() {
  return (
    <div role="status" aria-busy>
      <span className="sr-only">{P.loading}</span>
      <div className="invisible" aria-hidden>
        <div className="plan-name">{P.name.free}</div>
        <div className="py-4">
          <div className="text-body">{P.slopPuzzles.name}</div>
          <div className="mt-0.5 text-ui">{P.title}</div>
          <ul className="plan-places">
            <li>
              <i />
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
