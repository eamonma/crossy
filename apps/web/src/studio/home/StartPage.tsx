// Starting a puzzle: a crossword starts from one answer somebody wants in it. The word is typed, and once
// the typing stops black squares come in round the word. It is the Studio's first page until there is a
// puzzle, and the page New puzzle opens after that.
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { lettersOf } from "@crossy/studio";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cx, PageTitle } from "../../ui/primitives";
import { ErrorLine } from "../../ui/ErrorLine";
import { SIZES } from "./newPuzzle";
import type { NamedSize } from "./newPuzzle";
import { SizeChoice } from "./SizeChoice";
import { StartGrid } from "./StartGrid";

const words = Copy.studio.create;
const start = Copy.studio.start;
const NAMED: readonly NamedSize[] = ["mini", "daily", "sunday"];
const EXAMPLES = start.examples.split("\n");
const LONGEST = 40;

const matches = (query: string): boolean => window.matchMedia(query).matches;

/** An example typed letter by letter, a while whole, then the next. The last one stays. */
function useExamples(on: boolean): string {
  const [at, setAt] = useState({ example: 0, letters: 0 });
  const text = EXAMPLES[at.example]!;
  useEffect(() => {
    if (!on) return;
    const still = matches("(prefers-reduced-motion: reduce)");
    if (still) {
      if (at.letters === 0) setAt({ example: 0, letters: text.length });
      return;
    }
    const whole = at.letters >= text.length;
    if (whole && at.example === EXAMPLES.length - 1) return;
    const next = setTimeout(
      () =>
        setAt(
          whole
            ? { example: at.example + 1, letters: 0 }
            : { ...at, letters: at.letters + 1 },
        ),
      whole ? 2800 : at.letters === 0 ? 500 : 95,
    );
    return () => clearTimeout(next);
  }, [on, at, text]);
  return text.slice(0, at.letters);
}

export function StartPage({
  line,
  onBack,
  onCreate,
  onAnotherSize,
  onOpenFile,
  error,
  children,
}: {
  /** Under the title, when where the puzzles are saved is not what a person would expect. */
  line: string | null;
  /** To the puzzles, for somebody who has some. */
  onBack: (() => void) | undefined;
  onCreate: (size: NamedSize, word: string) => Promise<void>;
  /** Every size and symmetry, with the word that is typed. */
  onAnotherSize: (word: string) => void;
  /** A puzzle that is in a file already. */
  onOpenFile: () => void;
  /** Why the puzzle was not made. */
  error: string | null;
  /** Under the buttons. */
  children?: ReactNode;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [word, setWord] = useState("");
  const [size, setSize] = useState<NamedSize>("daily");
  const [typing, setTyping] = useState(false);
  const [making, setMaking] = useState(false);
  const example = useExamples(word === "" && !typing);
  const side = SIZES[size];
  const typed = lettersOf(word);
  const long = typed.length > side;
  // Whoever pressed New puzzle has seen an example, and is here to type. On a phone that would open the
  // keyboard over the page.
  const [arrives] = useState(onBack !== undefined);
  useEffect(() => {
    if (arrives && matches("(pointer: fine)")) field.current?.focus();
  }, [arrives]);
  return (
    <form
      className="st-start"
      onSubmit={(e) => {
        e.preventDefault();
        if (long || making) return;
        setMaking(true);
        void onCreate(size, word).finally(() => setMaking(false));
      }}
    >
      <header className="st-start-head">
        {onBack !== undefined && (
          <Button
            type="button"
            variant="quietLink"
            className="mb-1"
            onClick={onBack}
          >
            <ChevronLeftIcon />
            {Copy.studio.editor.back}
          </Button>
        )}
        <PageTitle>
          {onBack === undefined ? Copy.studio.list.title : Copy.studio.list.new}
        </PageTitle>
        {line !== null && (
          <p className="mt-1 text-ui text-text-muted">{line}</p>
        )}
      </header>
      <div className="st-start-word-field">
        <label htmlFor={id} className="text-title font-semibold">
          {start.word}
        </label>
        <Input
          ref={field}
          id={id}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={LONGEST}
          value={word}
          aria-invalid={long || undefined}
          aria-describedby={long ? `${id}-long` : undefined}
          onChange={(e) => setWord(e.target.value)}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
        />
        {long && (
          <div id={`${id}-long`}>
            <ErrorLine role="alert">
              {words.themeTooLong({ answer: word.trim() })}
            </ErrorLine>
          </div>
        )}
      </div>
      <div className="st-start-stage">
        <StartGrid
          size={size}
          letters={(word !== "" || typing ? typed : lettersOf(example)).slice(
            0,
            side,
          )}
          example={word === ""}
        />
      </div>
      <div className="st-start-rest">
        <fieldset
          className={cx("st-sizes st-sizes-named", "m-0 border-0 p-0")}
          // A press on a size leaves the keyboard on the word.
          onPointerDown={(e) => e.preventDefault()}
        >
          <legend className="sr-only">{words.size}</legend>
          {NAMED.map((name) => (
            <SizeChoice
              key={name}
              name={`${id}-size`}
              checked={size === name}
              onChoose={() => setSize(name)}
              side={SIZES[name]}
              label={words[name]}
            />
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-x-1 gap-y-2">
          <Button type="submit" size="lg" disabled={long || making}>
            {words.submit}
          </Button>
          <Button
            type="button"
            size="lg"
            variant="ghost"
            onClick={() => onAnotherSize(word.trim())}
          >
            {words.custom}
          </Button>
          <Button type="button" size="lg" variant="ghost" onClick={onOpenFile}>
            {Copy.studioFiles.opening.show}
          </Button>
        </div>
        {error !== null && <ErrorLine role="alert">{error}</ErrorLine>}
        {children}
      </div>
    </form>
  );
}
