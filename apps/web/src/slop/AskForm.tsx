// Asking for a puzzle: the words, whom for, how large, how hard, and whether friends are shown the words.
// The same form on the page where someone asks and in a waiting room whose words are being changed, which
// is somebody's already. Whatever the API says no to is said here, with the words still in the field.
import { useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { ChevronDownIcon, PersonIcon } from "@radix-ui/react-icons";
import {
  askedWords,
  SLOP_LEVELS,
  SLOP_SIZES,
  SLOP_WORDS_MAX,
} from "@crossy/protocol";
import type { AskSlopRequest } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { CrewGlyph } from "../crews/CrewGlyph";
import { ErrorLine } from "../ui/ErrorLine";
import { Segmented } from "../ui/settings/layout";
import type { WhyNot } from "./api";
import { COUNT_FROM, lengthOf, requestOf } from "./asking";
import type { Asking } from "./asking";
import { isVague, sayWhyNot, typeset } from "./say";
import { ShowPrompt } from "./ShowPrompt";
import type { Whom } from "./useAsk";
import type { PuzzlesLeft } from "./usePuzzlesLeft";
import { WhomMenu } from "./WhomMenu";

const C = Copy.slop.ask;

const VAGUE = [
  ["with", C.vagueWith],
  ["in", C.vagueIn],
  ["but", C.vagueBut],
] as const;

export function AskForm({
  asking,
  onChange,
  onAsk,
  refused,
  left: { full, line },
  whom,
  crew,
  note,
  cancel,
  autoFocus = false,
}: {
  asking: Asking;
  onChange: (asking: Asking) => void;
  /** Resolves once there is an answer. A yes takes the form away. */
  onAsk: (request: AskSlopRequest) => Promise<void>;
  /** Why the last ask came to nothing. */
  refused: WhyNot | null;
  /** How many more puzzles this person can ask for (usePuzzlesLeft.ts). */
  left: Pick<PuzzlesLeft, "full" | "line">;
  /** Whom it can be for, where that is still to choose. */
  whom?: Whom;
  /** What the crew is called that it is for, or null. */
  crew: string | null;
  /** Over the field: what asking does to a puzzle that is being made. */
  note?: string | undefined;
  cancel?: { readonly label: string; readonly run: () => void } | undefined;
  autoFocus?: boolean;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  /** Pressed with words that cannot be taken. Said until the words change. */
  const [no, setNo] = useState<"short" | "long" | "characters" | null>(null);
  const { words, size, level, show } = asking;
  const change = (to: Partial<Asking>): void => {
    if (to.words !== undefined) setNo(null);
    onChange({ ...asking, ...to });
  };

  const ask = async (): Promise<void> => {
    if (busy || full !== null) return;
    const typed = askedWords(words);
    if ("no" in typed) {
      setNo(typed.no);
      field.current?.focus();
      return;
    }
    setBusy(true);
    await onAsk(requestOf({ ...asking, words: typed.words }));
    setBusy(false);
  };
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    void ask();
  };
  // One line, however many rows it takes: Enter asks, as the phone's keyboard says.
  const key = (e: KeyboardEvent): void => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void ask();
  };
  const add = (joiner: string): void => {
    const next = `${words.trim()} ${joiner} `;
    change({ words: next });
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.length, next.length);
    });
  };

  const about = lengthOf(words);
  // The words are at fault under the field. Everything else is over it.
  const atWords =
    no !== null
      ? Copy.slop.no[no]
      : refused?.why === "SLOP_WORDS"
        ? sayWhyNot(refused)
        : null;
  const over =
    no === null && refused !== null && refused.why !== "SLOP_WORDS"
      ? sayWhyNot(refused, crew !== null)
      : full;
  return (
    <form className="slop-ask" onSubmit={submit} noValidate>
      {note !== undefined && <p className="slop-notice">{note}</p>}
      {over !== null && (
        <p className="slop-notice" role="alert">
          {over}
        </p>
      )}
      <div className="slop-ask-top">
        <label htmlFor={`${id}words`}>{C.words}</label>
        {about > COUNT_FROM && (
          <span
            className="slop-count"
            data-over={about > SLOP_WORDS_MAX || undefined}
          >
            {C.count({ count: about, max: SLOP_WORDS_MAX })}
          </span>
        )}
      </div>
      <textarea
        id={`${id}words`}
        ref={field}
        className="slop-field ph-no-capture"
        rows={1}
        placeholder={typeset(C.example)}
        value={words}
        autoFocus={autoFocus}
        enterKeyHint="go"
        autoComplete="off"
        aria-invalid={atWords !== null || undefined}
        aria-describedby={`${id}help`}
        onChange={(e) => change({ words: e.target.value.replace(/\n/g, " ") })}
        onKeyDown={key}
      />
      <div id={`${id}help`} className="slop-help">
        {atWords !== null ? (
          <ErrorLine role="alert">{atWords}</ErrorLine>
        ) : isVague(words) ? (
          <>
            <p>{C.vague}</p>
            <div className="slop-adds ph-no-capture">
              {VAGUE.map(([joiner, label]) => (
                <Button
                  key={joiner}
                  type="button"
                  variant="secondary"
                  onClick={() => add(joiner)}
                >
                  {label({ words: typeset(words.trim()) })}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <p>{C.about}</p>
        )}
      </div>
      <ShowPrompt
        on={show}
        onChange={(on) => change({ show: on })}
        crew={crew}
        note={show ? null : C.keepOn}
      />
      <div className="slop-ask-row">
        <div className="slop-choices">
          {whom !== undefined && whom.crews.length > 0 && (
            <div className="slop-whom">
              <WhomMenu whom={whom} onChoose={(crewId) => change({ crewId })}>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  aria-label={`${C.who}: ${crew ?? C.justMe}`}
                >
                  {whom.crew === null ? (
                    <PersonIcon />
                  ) : (
                    <CrewGlyph people={whom.crew.people} you={whom.you} />
                  )}
                  <span>{crew ?? C.justMe}</span>
                  <ChevronDownIcon />
                </Button>
              </WhomMenu>
            </div>
          )}
          <Segmented
            ariaLabel={C.size}
            value={String(size)}
            options={SLOP_SIZES.map((n) => ({
              value: String(n),
              label: Copy.common.geometry({ cols: n, rows: n }),
            }))}
            onChange={(n) => change({ size: n === "9" ? 9 : 15 })}
          />
          <Segmented
            ariaLabel={C.level}
            value={level}
            options={SLOP_LEVELS.map((value) => ({ value, label: C[value] }))}
            onChange={(value) => change({ level: value })}
          />
        </div>
        <div className="slop-ask-foot">
          {cancel !== undefined && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={cancel.run}
            >
              {cancel.label}
            </Button>
          )}
          <Button type="submit" size="lg" disabled={busy || full !== null}>
            {busy ? C.making : C.make}
          </Button>
        </div>
      </div>
      {/* Always there, so a count that resets under an open page is announced. */}
      <p className={line === null ? "sr-only" : "slop-last"} role="status">
        {line}
      </p>
    </form>
  );
}
