// The two choices New game has once an account has crews: which of your puzzles, and who the game is
// with. Both are plain radio groups, so the arrows move between them and a form's keys work.
import { useEffect } from "react";
import { colorForUser } from "@crossy/protocol";
import { Link2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Bearer } from "../net/authedFetch";
import { ErrorLine } from "../ui/ErrorLine";
import { fetchPuzzles, membersOf, puzzleTitle } from "../ui/homeData";
import type { GameMember, GameSummary, PuzzleSummary } from "../ui/homeData";
import { slotForWireColor } from "../ui/identityRoster";
import { CapsLabel } from "../ui/primitives";
import { Silhouette } from "../ui/Silhouette";
import { useResource } from "../ui/useResource";
import type { WhyNot } from "./api";
import { CrewGlyph } from "./CrewGlyph";
import { CREWS_SHOWN } from "./desk";
import type { CrewsDesk } from "./desk";
import { crewNear } from "./nearCrew";
import type { CrewAtFinish } from "./nearCrew";
import { calledAtTable, crewName, sayPeople, sayWhyNot } from "./words";

const C = Copy.crews.newGame;

export type WithWhom =
  | { readonly kind: "crew"; readonly crewId: string }
  /** The people of a finished room, who are not exactly a crew yet. Starting makes them one. */
  | { readonly kind: "same" }
  | { readonly kind: "anyone" };

/** Who a finished room's next puzzle is for: everyone who had a seat to solve from, but the reader. */
export const peopleAfter = (
  after: GameSummary,
  you: string,
): readonly GameMember[] =>
  membersOf(after).filter(
    (member) => member.role !== "spectator" && member.userId !== you,
  );

/** The reader's crew that a finished room's people are, or nearly are. */
const crewAfter = (
  desk: CrewsDesk | null,
  after: GameSummary | undefined,
): CrewAtFinish | null =>
  desk?.crews.phase === "ready" && after !== undefined
    ? crewNear(desk.you, membersOf(after), desk.crews.data)
    : null;

/** What is chosen before anybody chooses. */
export function openingChoice(
  crewId: string | undefined,
  after: GameSummary | undefined,
  desk: CrewsDesk | null,
): WithWhom {
  // The room is a crew's, or its people are nearly one, and the reader is in that crew.
  const theirs =
    crewId ?? after?.crew?.crewId ?? crewAfter(desk, after)?.crewId;
  if (theirs !== undefined) return { kind: "crew", crewId: theirs };
  return after === undefined ? { kind: "anyone" } : { kind: "same" };
}

export function whyNotStarted(problem: WhyNot, forCrew: boolean): string {
  switch (problem.why) {
    case "CREW_KEPT":
      return C.keptFirst;
    case "busy":
      return forCrew ? C.tooMany : sayWhyNot(problem);
    case "CREW_NOT_FOUND":
      return Copy.crews.page.missing.title;
    default:
      return sayWhyNot(problem);
  }
}

/** The puzzles the reader has added, newest first. */
export function PuzzlePicker({
  apiBase,
  bearer,
  picked,
  onPick,
  onUpload,
  onNone,
}: {
  apiBase: string;
  bearer: Bearer;
  picked: string | null;
  onPick: (puzzleId: string) => void;
  onUpload: () => void;
  /** There are none: say where puzzles come from instead. */
  onNone: () => void;
}) {
  const [puzzles, reload] = useResource<PuzzleSummary[]>(
    () => fetchPuzzles(apiBase, bearer),
    [apiBase, bearer],
  );
  const none = puzzles.phase === "ready" && puzzles.data.length === 0;
  useEffect(() => {
    if (none) onNone();
  }, [none, onNone]);
  return (
    <fieldset className="crew-choice">
      <legend>
        <CapsLabel>{C.yourPuzzles}</CapsLabel>
      </legend>
      {puzzles.phase === "error" ? (
        <div className="flex flex-wrap items-center gap-3">
          <ErrorLine>{Copy.puzzles.loadFailed}</ErrorLine>
          <Button type="button" variant="secondary" onClick={reload}>
            {Copy.puzzles.retry}
          </Button>
        </div>
      ) : (
        <div
          className="crew-covers"
          {...(puzzles.phase === "loading" && {
            role: "status",
            "aria-busy": true,
            "aria-label": Copy.puzzles.loading,
          })}
        >
          {puzzles.phase === "loading"
            ? [0, 1, 2].map((i) => (
                <div key={i} className="crew-cover">
                  <Skeleton className="aspect-square w-full" />
                </div>
              ))
            : puzzles.data.map((puzzle) => (
                <label key={puzzle.puzzleId} className="crew-cover">
                  <input
                    type="radio"
                    name="puzzle"
                    className="sr-only"
                    checked={picked === puzzle.puzzleId}
                    onChange={() => onPick(puzzle.puzzleId)}
                  />
                  <Silhouette
                    mask={puzzle.mask}
                    className="crew-cover-puzzle"
                  />
                  <span className="crew-cover-title">
                    {puzzleTitle(puzzle)}
                  </span>
                </label>
              ))}
        </div>
      )}
      <Button
        type="button"
        variant="quietLink"
        className="mt-2 self-start"
        onClick={onUpload}
      >
        {C.upload}
      </Button>
    </fieldset>
  );
}

export function WithPicker({
  desk,
  after,
  chosen,
  opened,
  onChoose,
}: {
  desk: CrewsDesk;
  after: GameSummary | undefined;
  chosen: WithWhom;
  /** The crew the page was opened for, which is listed however long ago it last played. */
  opened: string | undefined;
  onChoose: (whom: WithWhom) => void;
}) {
  const { you } = desk;
  const all = desk.crews.phase === "ready" ? desk.crews.data : [];
  const keep = chosen.kind === "crew" ? chosen.crewId : opened;
  const crews = all.filter(
    (crew, i) => i < CREWS_SHOWN || crew.crewId === keep,
  );
  // Everyone from the last puzzle, unless that is one of the crews below.
  const same =
    after === undefined || after.crew || crewAfter(desk, after)?.same === true
      ? []
      : peopleAfter(after, you);
  return (
    <fieldset className="crew-choice">
      <legend>
        <CapsLabel>{C.with}</CapsLabel>
      </legend>
      {same.length > 0 && (
        <Option
          checked={chosen.kind === "same"}
          onChoose={() => onChoose({ kind: "same" })}
          mark={
            <CrewGlyph
              you={you}
              people={[you, ...same.map((person) => person.userId)].map(
                (userId) => ({
                  userId,
                  slot: slotForWireColor(colorForUser(userId)) ?? 0,
                }),
              )}
            />
          }
          title={C.same}
          note={sayPeople(
            same.map((person) => person.userId),
            calledAtTable(same),
            null,
          )}
        />
      )}
      {crews.map((crew) => {
        const others = crew.people.filter(
          (person) => person.userId !== you && !person.asked,
        );
        return (
          <Option
            key={crew.crewId}
            checked={chosen.kind === "crew" && chosen.crewId === crew.crewId}
            onChoose={() => onChoose({ kind: "crew", crewId: crew.crewId })}
            mark={<CrewGlyph you={you} people={crew.people} />}
            title={crewName(crew, you)}
            // A crew nobody named is called by these names already.
            note={
              crew.name === null
                ? null
                : sayPeople(
                    others.map((person) => person.userId),
                    calledAtTable(crew.people),
                    null,
                  )
            }
          />
        );
      })}
      <Option
        checked={chosen.kind === "anyone"}
        onChoose={() => onChoose({ kind: "anyone" })}
        mark={<Link2Icon aria-hidden />}
        title={C.anyone}
        note={C.anyoneNote}
      />
      <p className="mt-2 mb-0 text-caption text-pretty text-text-muted">
        {chosen.kind === "crew"
          ? C.crewLine
          : chosen.kind === "same"
            ? C.sameLine
            : C.anyoneLine}
      </p>
    </fieldset>
  );
}

function Option({
  checked,
  onChoose,
  mark,
  title,
  note,
}: {
  checked: boolean;
  onChoose: () => void;
  mark: React.ReactNode;
  title: string;
  note: string | null;
}) {
  return (
    <label className="crew-option">
      <span className="crew-option-mark">{mark}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-medium text-text">
          {title}
        </span>
        {note !== null && note !== "" && (
          <span className="block truncate text-caption text-text-muted">
            {note}
          </span>
        )}
      </span>
      <input type="radio" name="with" checked={checked} onChange={onChoose} />
    </label>
  );
}
