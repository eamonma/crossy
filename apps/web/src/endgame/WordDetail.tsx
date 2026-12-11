// A word's detail (design/post-game/ENDGAME-SURFACE.md section 5): the word alone replays on
// the board with every try, wrong letters and erasures included, while its strip fills in
// step. Under it sit three counts and the picks that belong to the word. It is a detour: it
// takes the log's space, the log stays mounted beneath it, and one press (the back button, or
// Escape) returns to where the log was.
//
// The strip shows who typed what by colour, as the board does. Its spoken form is one line of
// counts and never names who typed a wrong letter.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { ChevronLeftIcon, PlayIcon, ResetIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { WASH_ALPHA } from "../ui/mosaicReveal";
import type { RowWord } from "./logRows";
import {
  WORD_GAP_SECONDS,
  WORD_PAUSE_MS,
  WORD_START_MS,
  WORD_STEP_MS,
} from "./pace";
import type { People } from "./people";
import { PickCaption } from "./PickCaption";
import type { PlayLog } from "./playLog";
import { clockDigits } from "./sentences";
import type { RenderedPick } from "./sentences";
import type { StageBoardApi } from "./StageBoard";
import type { Keystroke } from "./wire";

/** The most tries shown under a square before the rest become a count. */
const TRIES_SHOWN = 3;

/** A square's history up to a step: what stands, and the tries before it, newest first. */
function tapeOf(evs: readonly Keystroke[], cell: number, step: number) {
  const tries: { ev: Keystroke; erased: boolean }[] = [];
  let standing: Keystroke | null = null;
  for (let i = 0; i < step; i++) {
    const e = evs[i] as Keystroke;
    if (e.cell !== cell) continue;
    if (standing !== null)
      tries.unshift({ ev: standing, erased: e.value === null });
    standing = e.value === null ? null : e;
  }
  return { standing, tries };
}

export function WordDetail({
  word,
  clueText,
  log,
  people,
  picks,
  board,
  sweep,
  backLabel,
  onClose,
}: {
  word: RowWord;
  /** The clue's prose, when the puzzle carries it. */
  clueText: string;
  log: PlayLog;
  people: People;
  /** The picks that belong to this word (logRows `picksOfWord`). */
  picks: readonly RenderedPick[];
  board: RefObject<StageBoardApi | null>;
  /** False under Reduce Motion: the word is lit with every try in its strip, and nothing
   * sweeps. */
  sweep: boolean;
  backLabel: string;
  onClose: () => void;
}) {
  const label = Copy.solve.clueName(word.clue);
  const evs = useMemo(() => {
    const cells = new Set(word.cells);
    return log.events.filter((e) => cells.has(e.cell));
  }, [log, word]);
  const typed = evs.filter((e) => e.value !== null).length;
  const peopleCount = new Set(evs.map((e) => e.userId)).size;

  const [step, setStep] = useState(evs.length);
  const [running, setRunning] = useState(false);
  const timer = useRef<number | null>(null);
  const region = useRef<HTMLDivElement>(null);

  const replay = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const b = board.current;
    if (!b) return;
    // The finished board, with the word lit strongly.
    b.invalidate();
    b.paint(log.count, false);
    b.spotlight(word.cells, true);
    if (!sweep || evs.length === 0) {
      setRunning(false);
      setStep(evs.length);
      return;
    }
    for (const cell of word.cells) b.set(cell, null);
    setRunning(true);
    setStep(0);
    let i = 0;
    const tick = (): void => {
      // A replay nobody is looking at waits for them.
      if (document.hidden) {
        timer.current = window.setTimeout(tick, WORD_STEP_MS);
        return;
      }
      const e = evs[i];
      if (!e) {
        setRunning(false);
        timer.current = null;
        return;
      }
      let before: Keystroke | undefined;
      for (let k = i - 1; k >= 0 && before === undefined; k--)
        if ((evs[k] as Keystroke).cell === e.cell) before = evs[k];
      b.set(e.cell, e.value === null ? null : e);
      // The flash, as in play: a letter erased, or a keystroke on another person's letter.
      if (
        before !== undefined &&
        before.value !== null &&
        (e.value === null || before.userId !== e.userId)
      )
        b.flash(e.cell, e.userId);
      i += 1;
      setStep(i);
      const next = evs[i];
      // A long real gap before the next keystroke earns a beat of stillness.
      const gap = next ? next.atSeconds - e.atSeconds : 0;
      timer.current = window.setTimeout(
        tick,
        WORD_STEP_MS + (gap >= WORD_GAP_SECONDS ? WORD_PAUSE_MS : 0),
      );
    };
    timer.current = window.setTimeout(tick, WORD_START_MS);
  }, [board, evs, log, word, sweep]);

  // Opening a word, or moving to another, replays it. Leaving stops the timers.
  useEffect(() => {
    replay();
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [replay, people]);
  // Focus lands on the detail, so the keyboard and a screen reader are in it at once. On the
  // region and not a button: a tap on the board should not leave a focus ring on Replay.
  useEffect(() => {
    region.current?.focus({ preventScroll: true });
  }, [word]);

  const shown = step > 0 ? evs[step - 1] : undefined;
  const first = evs[0];
  const last = evs[evs.length - 1];
  const facts = [
    Copy.endgame.word.squares({ count: word.cells.length }),
    Copy.endgame.word.typed({ count: typed }),
    Copy.endgame.word.people({ count: peopleCount }),
  ];

  return (
    <div
      ref={region}
      className="eg-detail"
      role="region"
      aria-label={label}
      tabIndex={-1}
    >
      <div className="eg-detail-head">
        <h2 className="eg-detail-label">{label}</h2>
        {clueText !== "" && (
          <span className="eg-detail-clue" title={clueText}>
            {clueText}
          </span>
        )}
        <span className="eg-detail-when eg-digits">
          {running && shown
            ? clockDigits(shown.atSeconds)
            : first && last
              ? Copy.endgame.word.span({
                  first: clockDigits(first.atSeconds),
                  last: clockDigits(last.atSeconds),
                })
              : ""}
        </span>
      </div>
      <div className="eg-detail-body">
        <div
          className="eg-strip ph-no-capture"
          role="img"
          aria-label={facts.join(", ")}
          style={{ "--eg-n": word.cells.length } as CSSProperties}
        >
          {word.cells.map((cell) => {
            const { standing, tries } = tapeOf(evs, cell, step);
            const right = standing !== null && standing.correct;
            const colour = people.colorOf(
              standing === null
                ? null
                : right
                  ? (log.ownerOf(cell) ?? standing.userId)
                  : standing.userId,
            );
            return (
              <div key={cell} className="eg-col">
                <span
                  className="eg-cellbox"
                  data-rebus={
                    standing?.value && standing.value.length > 1
                      ? ""
                      : undefined
                  }
                >
                  {standing !== null && (
                    <i
                      style={
                        right
                          ? { background: colour, opacity: WASH_ALPHA }
                          : { boxShadow: `inset 0 0 0 2.5px ${colour}` }
                      }
                    />
                  )}
                  <b>{standing?.value ?? ""}</b>
                </span>
                {tries.slice(0, TRIES_SHOWN).map((t, k) => {
                  const c = people.colorOf(t.ev.userId);
                  return (
                    <span
                      key={k}
                      className="eg-try"
                      data-gone={t.erased ? "" : undefined}
                    >
                      <i
                        style={
                          t.ev.correct
                            ? { background: c, opacity: WASH_ALPHA }
                            : { boxShadow: `inset 0 0 0 1.5px ${c}` }
                        }
                      />
                      <b>{(t.ev.value ?? "").charAt(0)}</b>
                    </span>
                  );
                })}
                {tries.length > TRIES_SHOWN && (
                  <span className="eg-more eg-digits">
                    {Copy.endgame.word.more({
                      count: tries.length - TRIES_SHOWN,
                    })}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="eg-facts eg-digits">
          {facts.map((fact, i) => (
            <span key={i}>
              {i > 0 && <span aria-hidden> · </span>}
              {fact}
            </span>
          ))}
        </p>
        {picks.length > 0 && (
          <ul className="eg-detail-picks">
            {picks.map((pick, i) => (
              <li key={i}>
                <PickCaption pick={pick} people={people} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="eg-detail-nav">
        <button type="button" className="eg-btn" onClick={onClose}>
          <ChevronLeftIcon width={18} height={18} aria-hidden />
          {backLabel}
        </button>
        <button
          type="button"
          className="eg-btn"
          data-kind="primary"
          onClick={replay}
        >
          {running ? <ResetIcon aria-hidden /> : <PlayIcon aria-hidden />}
          {running
            ? Copy.endgame.word.again
            : Copy.endgame.word.replay({ label })}
        </button>
      </div>
    </div>
  );
}
