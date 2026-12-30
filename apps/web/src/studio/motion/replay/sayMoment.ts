// What a step did, in one sentence, with the state it happened in at hand (copy/studioMotion.yaml).
import { Copy } from "@crossy/copy/studio";
import { BuildCode, GaveUp, TraceCode } from "@crossy/studio-desk";
import type { Moment, Run } from "./run";

const { step: steps, build, replay } = Copy.studioMotion;

const GAVE_UP: Record<number, string> = {
  [GaveUp.CannotBeFilled]: build.cannotBeFilled,
  [GaveUp.OutOfTime]: build.patternTooLong,
  [GaveUp.NoPattern]: build.noBlackSquares,
  [GaveUp.MovedOn]: build.movedOn,
};

export function sayMoment(run: Run, moment: Moment): string {
  if (moment.at < 0)
    return moment.part === "build"
      ? run.build!.open.pattern === undefined
        ? replay.emptyGrid
        : replay.startsWith
      : replay.toFill({
          count: [...run.wanted].filter(
            (slot) => moment.after.counts[slot] !== 1,
          ).length,
        });
  return moment.part === "build"
    ? sayBuild(run, moment.at)
    : sayFill(run, moment);
}

/** While steps go by too fast to read: how much has been tried. */
export const sayFast = ({ part, after }: Moment): string =>
  part === "fill"
    ? replay.wordsTried({ count: after.tried })
    : after.places.length > 0
      ? replay.waysTried({ count: after.arrangements })
      : replay.patternsTried({ count: after.patterns });

function sayBuild(run: Run, at: number): string {
  const { code, entry, added, reason } = run.build!.stepAt(at);
  const word = run.build!.open.themeEntries[entry] ?? "";
  switch (code) {
    case BuildCode.Restart:
      return run.build!.open.pattern === undefined
        ? build.startsAgain
        : build.startsAgainWith;
    case BuildCode.Place:
      return build.goesIn({ word });
    case BuildCode.TakeBack:
      return build.comesOut({ word });
    case BuildCode.Squares:
      return added.length > 0 ? build.squaresGoIn : build.squaresComeOut;
    case BuildCode.Trying:
      return build.complete;
    case BuildCode.GaveUp:
      return GAVE_UP[reason] ?? "";
    case BuildCode.Chosen:
      return build.patternWorks;
  }
  return "";
}

function sayFill(run: Run, moment: Extract<Moment, { part: "fill" }>): string {
  const fill = run.fill!;
  const { code, slot, word: id, count, dead, status } = fill.stepAt(moment.at);
  const entry = slot < 0 ? "" : run.nameOf(slot);
  const word = fill.words[id] ?? "";
  switch (code) {
    case TraceCode.Pick:
      return steps.next({ entry, count });
    case TraceCode.Try:
      return steps.goesIn({ word, entry });
    case TraceCode.Dead:
      return dead < 0 || dead === slot
        ? steps.wordFails({ word, entry })
        : steps.deadEnd({ word, entry, crossing: run.nameOf(dead) });
    case TraceCode.Undo:
      return steps.comesOut({ word, entry });
    case TraceCode.Refute: {
      const only = moment.after.only[slot]!;
      return only < 0 ? "" : steps.onlyWord({ word: fill.words[only]!, entry });
    }
    case TraceCode.Spent:
      return steps.noneLeft({ entry });
    case TraceCode.Restart:
      return steps.startsAgain;
    case TraceCode.End:
      return [
        run.partly && moment.after.filled < fill.open.slots.length
          ? steps.areaFilled
          : steps.filled,
        steps.cannotBeFilled,
        steps.outOfTime,
      ][status]!;
  }
  return "";
}
