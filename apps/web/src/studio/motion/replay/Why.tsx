// Why: what is beside the grid while a replay is held. For a word that failed, the letters each of
// the two entries could have where they cross, the last words ruled out, and how the change got
// there. For the others, what the step changed or what it was chosen from.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { GaveUp, TraceCode } from "@crossy/studio-desk";
import type { StepCause } from "../../contracts";
import { joinList } from "../../../ui/listJoin";
import { Figures } from "../../Figures";
import { EntryName, Num, Part } from "./Part";
import type { Shown } from "./Part";
import { hardest } from "./hardest";
import type { Moment } from "./run";
import { WordsPart } from "./Words";

const words = Copy.studioMotion.why;
const { sofar, sum } = Copy.studioMotion;
type OfFill = Shown & { moment: Extract<Moment, { part: "fill" }> };
/** Rows of a table before the rest are only counted. */
const ROWS = 8;
const HARDEST = 5;

export function Why({ replay, state }: Shown) {
  const { moment, over, asking } = state;
  if (over) return <Sum {...{ replay, state }} />;
  if (moment.at < 0) return null;
  if (moment.part === "build")
    return (
      <SoFar
        after={moment.after}
        reason={reasonAt(replay, moment.at)}
        marked={replay.view.picture.dead.length > 0}
      />
    );
  // The answer comes first on the page, so nothing is there until it is.
  if (asking) return null;
  const shown = { replay, state, moment };
  switch (replay.run.fill!.codeAt(moment.at)) {
    case TraceCode.Pick:
      return (
        <>
          <Hardest {...shown} />
          <WordsPart {...shown} />
        </>
      );
    case TraceCode.Try:
      return (
        <>
          <Crossings {...shown} />
          <WordsPart {...shown} />
        </>
      );
    case TraceCode.Dead:
      return (
        <>
          <Cause {...shown} />
          <WordsPart {...shown} />
        </>
      );
    case TraceCode.Undo:
    case TraceCode.Refute:
    case TraceCode.Spent:
      return <WordsPart {...shown} />;
  }
  return null;
}

// ------------------------------------------------------------------ a word that failed

function Cause({ moment, ...shown }: OfFill) {
  const { run } = shown.replay;
  const cause = shown.state.answer?.cause;
  if (cause == null) return null;
  const fill = run.fill!;
  const word = fill.words[fill.stepAt(moment.at).word]!;
  const dead = run.nameOf(cause.dead);
  if (cause.repeated !== null)
    return (
      <Part
        title={words.title({ entry: dead })}
        note={words.repeated({ entry: dead, word: cause.repeated })}
      />
    );
  const { squares, offsets } = fill.open.slots[cause.dead]!;
  const at = offsets[squares.indexOf(cause.square)]!;
  const own = cause.via === fill.stepAt(moment.at).slot;
  return (
    <>
      {cause.takes !== null && (
        <Part title={words.title({ entry: dead })} note={words.neither}>
          <Letters
            {...{ dead, via: run.nameOf(cause.via), takes: cause.takes }}
            by={
              own
                ? words.puts({ word })
                : words.gives({ entry: run.nameOf(cause.via) })
            }
          />
        </Part>
      )}
      {cause.last !== null && (
        <Part title={words.lastWords({ count: cause.last.count, entry: dead })}>
          <ul className="rp-words">
            {cause.last.words.map((last) => (
              <li key={last}>
                <s>
                  {last.slice(0, at)}
                  <b>{last[at]}</b>
                  {last.slice(at + 1)}
                </s>
              </li>
            ))}
            {cause.last.count > cause.last.words.length && (
              <li>
                {words.more({
                  count: cause.last.count - cause.last.words.length,
                })}
              </li>
            )}
          </ul>
        </Part>
      )}
      <Reach {...shown} {...{ cause, word, dead }} />
    </>
  );
}

/** Two rows of the alphabet. A letter in both would have saved the word. */
function Letters({
  dead,
  via,
  takes: [gives, needs],
  by,
}: {
  dead: string;
  via: string;
  takes: NonNullable<StepCause["takes"]>;
  by: string;
}) {
  const spoken = words.spoken({
    entry: dead,
    needs: joinList(lettersIn(needs)),
    other: via,
    gives: joinList(lettersIn(gives)),
  });
  return (
    <div className="rp-letters" role="img" aria-label={spoken}>
      <p>{words.needs({ entry: dead })}</p>
      <Alphabet marked={needs} as="needs" />
      <p>{by}</p>
      <Alphabet marked={gives} as="gives" />
    </div>
  );
}
const ALPHABET = Array.from({ length: 26 }, (_, i) =>
  String.fromCharCode(65 + i),
);
const lettersIn = (set: number): string[] =>
  ALPHABET.filter((_, i) => ((set >> i) & 1) === 1);
function Alphabet({ marked, as }: { marked: number; as: "needs" | "gives" }) {
  return (
    <div className="rp-alphabet" data-as={as}>
      {ALPHABET.map((letter, i) => (
        <span key={letter} data-on={((marked >> i) & 1) === 1 || undefined}>
          {letter}
        </span>
      ))}
    </div>
  );
}

/** The entries between the word and the one it left with none, which it may not even cross. */
function Reach({
  cause,
  word,
  dead,
  ...shown
}: Shown & { cause: StepCause; word: string; dead: string }) {
  if (cause.reach.length < 2) return null;
  return (
    <Part title={words.reaches({ word, entry: dead })}>
      <Table head={[words.entry, words.wordsBefore, words.with({ word })]}>
        {cause.reach.map(({ entry, before, after }) => (
          <tr key={entry} data-dead={entry === cause.dead || undefined}>
            <td>
              <EntryName {...shown} slot={entry} />
            </td>
            <td>
              <Num of={before} />
            </td>
            <td>
              <Num of={after} />
            </td>
          </tr>
        ))}
      </Table>
    </Part>
  );
}

// ------------------------------------------------------------------ a word that went in

function Crossings({ moment, ...shown }: OfFill) {
  const { run } = shown.replay;
  const fill = run.fill!;
  const { slot, word: id } = fill.stepAt(moment.at);
  const word = fill.words[id]!;
  const crossing = new Set(fill.crossings(slot));
  const { before, after } = moment;
  const changed = fill.changedAt(moment.at).filter((other) => other !== slot);
  const near = changed
    .filter((other) => crossing.has(other))
    .sort((a, b) => after.counts[a]! - after.counts[b]!);
  // One that lost the word itself, because no word goes in twice, is not news.
  const far = changed.filter(
    (other) =>
      !crossing.has(other) && before.counts[other]! - after.counts[other]! > 1,
  );
  const settled = changed.filter(
    (other) => after.counts[other] === 1 && before.counts[other]! > 1,
  );
  if (near.length === 0) return null;
  const notes = [
    near.length > ROWS && words.moreCrossings({ count: near.length - ROWS }),
    far.length > 0 && words.further({ count: far.length, word }),
    settled.length > 0 && words.settled({ count: settled.length }),
  ].filter(Boolean);
  return (
    <Part title={words.does({ word })} note={notes.join(" ")}>
      <Table head={[words.crossingEntry, words.wordsBefore, words.wordsNow]}>
        {near.slice(0, ROWS).map((other) => (
          <tr key={other}>
            <td>
              <EntryName {...shown} slot={other} />
            </td>
            <td>
              <Num of={before.counts[other]!} />
            </td>
            <td>
              {after.counts[other] === 1 ? (
                fill.words[after.only[other]!]
              ) : (
                <Num of={after.counts[other]!} />
              )}
            </td>
          </tr>
        ))}
      </Table>
    </Part>
  );
}

// ------------------------------------------------------------------ an entry that was chosen

function Hardest({ moment, ...shown }: OfFill) {
  const { run } = shown.replay;
  const { slot } = run.fill!.stepAt(moment.at);
  const all = hardest(run, moment.before);
  return (
    <Part
      title={words.hardest}
      beside={words.ofNotFilled({ count: all.length })}
      note={words.hardestNote}
    >
      <Table head={[words.entry, words.wordsLeft, words.ranOut, words.result]}>
        {all.slice(0, HARDEST).map((entry) => (
          <tr key={entry.slot} data-hand={entry.slot === slot || undefined}>
            <td>
              <EntryName {...shown} slot={entry.slot} />
            </td>
            <td>
              <Num of={entry.words} />
            </td>
            <td>
              <Num of={entry.ranOut} />
            </td>
            <td>
              <Num of={Math.round(entry.result * 10) / 10} />
            </td>
          </tr>
        ))}
      </Table>
    </Part>
  );
}

// ------------------------------------------------------------------ making the grid

const REASONS: readonly (readonly [number, string])[] = [
  [GaveUp.CannotBeFilled, sofar.cannotBeFilled],
  [GaveUp.OutOfTime, sofar.tooLong],
  [GaveUp.NoPattern, sofar.noBlackSquares],
  [GaveUp.MovedOn, sofar.movedOn],
];
const reasonAt = ({ run }: Shown["replay"], at: number): number =>
  run.build!.stepAt(at).reason;

function SoFar({
  after,
  reason,
  marked,
}: {
  after: Extract<Moment, { part: "build" }>["after"];
  /** Why the pattern in hand was given up, or 0. */
  reason: number;
  /** An entry is marked in the grid. */
  marked: boolean;
}) {
  const reasons = REASONS.filter(([why]) => after.gaveUp[why]! > 0);
  const { skipped } = after;
  return (
    <>
      {reasons.length > 0 && (
        <Part title={sofar.givenUp} note={marked ? sofar.marked : undefined}>
          <Table>
            {reasons.map(([why, text]) => (
              <tr key={why} data-this={why === reason || undefined}>
                <td>{text}</td>
                <td>
                  <Num of={after.gaveUp[why]!} />
                </td>
              </tr>
            ))}
          </Table>
        </Part>
      )}
      <Part
        title={sofar.title}
        note={skipped > 0 ? sofar.notRecorded({ count: skipped }) : undefined}
      >
        <Table>
          {after.places.length > 0 && (
            <tr>
              <td>{sofar.ways}</td>
              <td>
                <Num of={after.arrangements} />
              </td>
            </tr>
          )}
          <tr>
            <td>{sofar.patterns}</td>
            <td>
              <Num of={after.patterns} />
            </td>
          </tr>
        </Table>
      </Part>
    </>
  );
}

// ------------------------------------------------------------------ the end

/** What it all took. */
function Sum(shown: Shown) {
  const { run } = shown.replay;
  const { build, fill } = run;
  const rows: [number, string][] = [];
  if (build !== null) {
    const { arrangements, patterns } = build.end;
    if (build.open.themeEntries.length > 0)
      rows.push([arrangements, sum.ways({ count: arrangements })]);
    rows.push([patterns, sum.patterns({ count: patterns })]);
  }
  if (fill !== null) {
    const { end } = fill;
    rows.push([end.tried, sum.tried({ count: end.tried })]);
    if (fill.stepAt(fill.steps - 1).status === 0) {
      let stayed = 0;
      for (let held = end.held; held !== null; held = held.under)
        if (held.word >= 0 && !held.forced) stayed++;
      const followed = end.filled - run.whole - stayed;
      rows.push([stayed, sum.stayed({ count: stayed })]);
      rows.push([followed, sum.followed({ count: followed })]);
    } else rows.push([fill.best, sum.best({ count: fill.best })]);
  }
  const worst = [...(fill?.end.fails ?? [])]
    .map((times, slot) => ({ times, slot }))
    .filter(({ times }) => times > 0)
    .sort((a, b) => b.times - a.times)
    .slice(0, 3);
  return (
    <>
      <dl className="rp-sum">
        {rows.map(([n, text]) => (
          <div key={text}>
            <dt>{text}</dt>
            <dd>
              <Num of={n} />
            </dd>
          </div>
        ))}
      </dl>
      {worst.length > 0 && (
        <Part title={sum.ranOut}>
          <Table>
            {worst.map(({ slot, times }) => (
              <tr key={slot}>
                <td>
                  <EntryName {...shown} slot={slot} />
                </td>
                <td>
                  <Num of={times} />
                </td>
              </tr>
            ))}
          </Table>
        </Part>
      )}
    </>
  );
}

function Table({
  head,
  children,
}: {
  head?: readonly string[];
  children: ReactNode;
}) {
  return (
    <table className="rp-table">
      {head !== undefined && (
        <thead>
          <tr>
            {head.map((text) => (
              <th key={text} scope="col">
                <Figures>{text}</Figures>
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>{children}</tbody>
    </table>
  );
}
