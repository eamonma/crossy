// The words for the entry in hand: the ones that didn't work struck through, the one being tried
// marked, and the best of the ones still to try.
import { Copy } from "@crossy/copy/studio";
import { TraceCode } from "@crossy/studio-desk";
import type { Held } from "@crossy/studio-desk";
import { num, Part } from "./Part";
import type { Shown } from "./Part";

const words = Copy.studioMotion.why;
/** The most words listed. The ones still to try always have a few of the places. */
const LISTED = 10;
const TO_TRY = 3;

export function WordsPart({ replay, state }: Shown) {
  const { run } = replay;
  const { moment, answer } = state;
  if (moment.part === "build") return null;
  const fill = run.fill!;
  const { code, slot } = fill.stepAt(moment.at);
  const spent = code === TraceCode.Spent;
  const held = placeOf(spent ? moment.before.held : moment.after.held, slot);
  if (held === null) return null;

  const going = code === TraceCode.Try || code === TraceCode.Dead;
  const tried = triesOf(held).filter((step) => !going || step !== moment.at);
  const listed = tried.slice(-(going ? LISTED - TO_TRY - 1 : LISTED));
  const wordAt = (step: number) => fill.words[fill.stepAt(step).word]!;
  const now = going ? wordAt(moment.at) : null;
  // The count of a word that has just come out still has that word in it.
  const left =
    spent || code === TraceCode.Refute
      ? 0
      : code === TraceCode.Undo
        ? moment.after.counts[slot]! - 1
        : moment.before.counts[slot]!;
  const scores = new Map(answer?.words.map(({ word, score }) => [word, score]));
  const rest = (answer?.words ?? [])
    .filter(({ word }) => word !== now)
    .slice(0, Math.max(TO_TRY, LISTED - listed.length));
  const more = left - rest.length - (now === null ? 0 : 1);
  return (
    <Part
      title={words.wordsFor({ entry: run.nameOf(slot) })}
      beside={left === 0 ? words.noneLeft : words.left({ count: left })}
      note={rest.length > 0 ? words.scores : undefined}
    >
      <ul className="rp-words">
        {tried.length > listed.length && (
          <li>{words.moreTried({ count: tried.length - listed.length })}</li>
        )}
        {listed.map((step) => (
          <li key={step}>
            <button
              type="button"
              aria-label={words.struck({ word: wordAt(step) })}
              onClick={() => replay.holdAt(step + run.lead + 1)}
            >
              <s>{wordAt(step)}</s>
            </button>
          </li>
        ))}
        {now !== null && (
          <li>
            <mark data-dead={code === TraceCode.Dead || undefined}>{now}</mark>
            {scores.has(now) && <small>{scores.get(now)}</small>}
          </li>
        )}
        {rest.map(({ word, score }) => (
          <li key={word}>
            {word}
            <small>{score}</small>
          </li>
        ))}
        {more > 0 && answer !== null && (
          <li>{rest.length > 0 ? words.more({ count: more }) : num(more)}</li>
        )}
      </ul>
    </Part>
  );
}

/** The slot's own place among the words so far. */
function placeOf(held: Held | null, slot: number): Held | null {
  while (held !== null && held.slot !== slot) held = held.under;
  return held;
}

/** The steps that tried a word there, oldest first. */
function triesOf({ tries }: Held): number[] {
  const out: number[] = [];
  for (let t = tries; t !== null; t = t.under) out.push(t.step);
  return out.reverse();
}
