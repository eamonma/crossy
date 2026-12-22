// Statistics: the counts constructors watch. Word count against the limit for the puzzle's kind,
// how long the entries run, and which letters are in the grid.
import { useMemo } from "react";
import { Copy } from "@crossy/copy/studio";
import { useSource } from "../../grid/source";
import { cx } from "../../ui/primitives";
import { useStudio } from "../contracts";
import type { PanelProps } from "../contracts";
import { goToEntry, tagOf } from "./useSelected";
import { scoresOf, statisticsOf } from "./statisticsOf";
import { Figures } from "../Figures";

const words = Copy.studio.stats;
const scoreWords = Copy.studioWords.scores;

export function Statistics({ studio, services }: PanelProps) {
  const view = useStudio(studio, (state) => state.view);
  const limit = useStudio(studio, (s) => s.document.rules.maxWordCount);
  const { numbers, entries, slices } = view;
  const { averageLength, lengths, letters, unused } = useMemo(
    () => statisticsOf({ entries, slices }),
    [entries, slices],
  );
  const over = limit !== null && numbers.wordCount > limit;
  const most = Math.max(1, ...lengths.map(({ count }) => count));
  const ofTotal = (count: number): string =>
    words.ofTotal({ count, total: numbers.wordCount });
  return (
    <div className="st-stats">
      <h2 className="m-0 text-body font-semibold">
        {Copy.studio.panels.statistics.title}
      </h2>
      <dl className="st-figures">
        <Figure
          name={words.words}
          value={String(numbers.wordCount)}
          warn={over}
          note={over ? words.overLimit({ max: limit }) : undefined}
        />
        <Figure
          name={words.blackSquares}
          value={String(numbers.blackSquares)}
        />
        <Figure name={words.filled} value={ofTotal(numbers.filledEntries)} />
        <Figure name={words.clued} value={ofTotal(numbers.cluedEntries)} />
        <Figure
          name={words.average}
          value={averageLength === null ? "–" : averageLength.toFixed(1)}
        />
        <Figure
          name={words.unchecked}
          value={String(numbers.uncheckedSquares)}
        />
      </dl>

      <Scores {...{ studio, services }} />

      {lengths.length > 0 && (
        <section>
          <h3 className="st-stats-head">{words.lengths}</h3>
          <ul className="st-lengths">
            {lengths.map(({ length, count }) => (
              <li
                key={length}
                aria-label={words.lengthRow({ count, length: String(length) })}
              >
                <span aria-hidden className="st-lengths-n">
                  {length}
                </span>
                <span aria-hidden className="st-lengths-track">
                  <span
                    className="st-lengths-bar"
                    style={{ width: `${(100 * count) / most}%` }}
                  />
                </span>
                <span aria-hidden className="st-lengths-n">
                  {count}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="st-stats-head">{words.letters}</h3>
        {slices.letters.size === 0 ? (
          <p className="m-0 text-ui text-text-muted">{words.noLetters}</p>
        ) : (
          <>
            <ul className="st-letters">
              {letters.map(({ letter, count }) => (
                <li
                  key={letter}
                  aria-label={words.letterRow({ letter, count })}
                  className={cx(count === 0 && "st-letters-none")}
                >
                  <span aria-hidden>{letter}</span>
                  <span aria-hidden className="st-letters-n">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
            {unused.length > 0 && unused.length <= 10 && (
              <p className="mt-2 mb-0 text-caption text-text-muted">
                {words.missing({ letters: unused.join(" ") })}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** What the filled entries score, from the word list. */
function Scores({ studio, services }: Pick<PanelProps, "studio" | "services">) {
  const entries = useStudio(studio, (state) => state.view.entries);
  const scores = useSource(services.autofill.scores);
  const { average, lowest } = useMemo(
    () => scoresOf(entries, scores),
    [entries, scores],
  );
  if (lowest.length === 0) return null;
  return (
    <section>
      <h3 className="st-stats-head">{scoreWords.lowest}</h3>
      <ul>
        {lowest.map(({ entry, score }) => (
          <li key={`${entry.dir}-${entry.number}`}>
            <button
              type="button"
              className="sw-row"
              onClick={() => goToEntry(studio, entry)}
            >
              <span className="font-medium tabular-nums">{tagOf(entry)}</span>
              <span className="min-w-0 truncate font-mono text-caption">
                {entry.letters}
              </span>
              <span className="ml-auto text-caption text-text-muted">
                {score === null ? (
                  scoreWords.none
                ) : (
                  <Figures>{String(score)}</Figures>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 mb-0 text-caption text-text-muted">
        {average !== null && (
          <span className="text-text">
            {scoreWords.averageIs({ score: average })}{" "}
          </span>
        )}
        {scoreWords.hint}
      </p>
    </section>
  );
}

function Figure({
  name,
  value,
  note,
  warn = false,
}: {
  name: string;
  value: string;
  note?: string | undefined;
  warn?: boolean;
}) {
  return (
    <div>
      <dt className="text-caption text-text-muted">{name}</dt>
      <dd
        className={cx("m-0 text-lead font-medium", warn && "text-danger-text")}
      >
        {value}
      </dd>
      {note !== undefined && (
        <dd className="m-0 text-caption text-danger-text">{note}</dd>
      )}
    </div>
  );
}
