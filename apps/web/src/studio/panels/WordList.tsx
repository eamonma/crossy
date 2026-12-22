// Word list: look through every word autofill can use, and say which it may not.
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { CircleBackslashIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSource } from "../../grid/source";
import { otherWords, spellIn } from "../autofill";
import { usePreferences, useStudio } from "../contracts";
import type { EntryView, FoundWords, PanelProps } from "../contracts";
import { WORD_LIST } from "../fill/lists";
import { MinScore } from "./Fill";
import { WordListState } from "./FillRun";
import { useOwnWords } from "./useOwnWords";
import { nameOf, tagOf, useSelected } from "./useSelected";
import "./panels.css";

const text = Copy.studioWords.wordList;
const MOST = 100;
/** Long enough that a pattern being typed is one question. */
const SETTLE_MS = 120;

/** What was typed, as a pattern: a space or a dot is a blank. Null when it is not one. */
export function searchOf(typed: string): string | null {
  const pattern = typed.toUpperCase().replace(/[ ._]/g, "?");
  return /^[A-Z?*]+$/.test(pattern) ? pattern : null;
}

export function WordList({ studio, services, form }: PanelProps) {
  const { autofill } = services;
  const survey = useSource(autofill.survey);
  const entry = useSelected(studio);
  const rules = useStudio(studio, (s) => s.document.autofill);
  const own = useOwnWords(services.ownWords);
  const { crudeWords } = usePreferences(services.preferences);
  const [typed, setTyped] = useState("");
  const [follow, setFollow] = useState(true);
  const [found, setFound] = useState<FoundWords | null>(null);
  const ids = useId();

  const following = follow && entry !== undefined;
  const shown = following ? entry.pattern : typed;
  const pattern = shown === "" ? null : searchOf(shown);
  const ready = survey.status === "ready";
  const { minScore, excluded } = rules;
  useEffect(() => {
    if (!ready || pattern === null) return;
    let left = false;
    const timer = setTimeout(() => {
      autofill.findWords(pattern, MOST).then(
        (words) => !left && setFound(words),
        () => {}, // the survey says what is wrong with the word list
      );
    }, SETTLE_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [autofill, ready, pattern, minScore, excluded, own, crudeWords]);

  const results = pattern === null ? null : found;
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <h2 className="m-0 text-body font-semibold">
          {Copy.studio.panels.wordList.title}
        </h2>
        {!ready ? (
          <WordListState state={survey} onRetry={autofill.retry} />
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <Input
                value={shown}
                aria-label={text.search}
                aria-describedby={`${ids}-help`}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={30}
                onChange={(e) => {
                  setFollow(false);
                  setTyped(e.target.value);
                }}
              />
              <p
                id={`${ids}-help`}
                className="m-0 text-caption text-text-muted"
              >
                {shown !== "" && pattern === null ? text.badPattern : text.help}
              </p>
            </div>
            {entry !== undefined && (
              <Label>
                <Switch
                  checked={follow}
                  onCheckedChange={(on) => {
                    if (!on) setTyped(entry.pattern);
                    setFollow(on);
                  }}
                />
                {text.follow({ entry: tagOf(entry) })}
              </Label>
            )}
          </>
        )}
      </div>
      <div className="sw-scroll flex flex-col gap-4 text-ui">
        {results !== null && (
          <section aria-label={text.listLabel}>
            <p className="m-0 mb-1 text-text-muted" role="status">
              {results.total === 0
                ? text.none
                : text.count({ count: results.total })}{" "}
              {results.total > results.words.length &&
                text.showing({ count: results.words.length })}
            </p>
            <ul>
              {results.words.map(({ word, score }) => (
                <Result key={word} {...{ studio, entry, word, score }} />
              ))}
            </ul>
          </section>
        )}
        <Options {...{ studio, services }} />
      </div>
    </div>
  );
}

/** One word: put it in the selected entry if it fits there, or keep autofill from using it. */
function Result({
  studio,
  entry,
  word,
  score,
}: Pick<PanelProps, "studio"> & {
  entry: EntryView | undefined;
  word: string;
  score: number;
}) {
  const view = useStudio(studio, (s) => s.view);
  const editable = useStudio(studio, (s) => s.editable);
  const fits =
    entry !== undefined &&
    !entry.locked &&
    matches(entry.pattern, word) &&
    entry.letters !== word;
  return (
    <li className="sw-word">
      <button
        type="button"
        className="sw-word-use"
        disabled={!editable || !fits}
        aria-label={
          entry === undefined
            ? word
            : fits
              ? text.useIn({ word, entry: nameOf(entry) })
              : text.doesNotFit({ word, entry: nameOf(entry) })
        }
        onPointerEnter={() =>
          fits &&
          studio.session.set({
            trying: {
              squares: entry.squares,
              values: spellIn(view, entry, word),
            },
          })
        }
        onPointerLeave={() => fits && studio.session.set({ trying: null })}
        onClick={() => {
          studio.session.set({ trying: null });
          for (const command of otherWords(view, entry!).put(word))
            studio.run(command, { join: `list/${word}` });
        }}
      >
        <span className="sw-word-letters">{word}</span>
        <span className="sw-word-note" />
        <span />
        <span className="sw-word-score">{score}</span>
      </button>
      <span className="sw-word-more">
        <Button
          variant="ghost"
          size="icon"
          aria-label={Copy.studioWords.fill.exclude({ word })}
          title={Copy.studioWords.fill.exclude({ word })}
          disabled={!editable}
          onClick={() => studio.run({ type: "exclude", word })}
        >
          <CircleBackslashIcon aria-hidden />
        </Button>
      </span>
    </li>
  );
}

const matches = (pattern: string, word: string): boolean =>
  pattern.length === word.length &&
  [...pattern].every((letter, i) => letter === "?" || letter === word[i]);

function Options({
  studio,
  services,
}: Pick<PanelProps, "studio" | "services">) {
  const { preferences, ownWords } = services;
  const { crudeWords } = usePreferences(preferences);
  const excluded = useStudio(studio, (s) => s.document.autofill.excluded);
  const editable = useStudio(studio, (s) => s.editable);
  const own = useOwnWords(ownWords);
  const [adding, setAdding] = useState("");
  const word = adding.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (
    <>
      <section className="flex flex-col gap-3">
        <MinScore studio={studio} />
        <div>
          <Label>
            <Switch
              checked={crudeWords}
              onCheckedChange={(on) => preferences.set({ crudeWords: on })}
            />
            {text.crude}
          </Label>
          <p className="mt-1 mb-0 text-caption text-text-muted">
            {text.crudeHint}
          </p>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-ui font-semibold">{text.excluded.title}</h3>
        {excluded.length + own.excluded.length === 0 && (
          <p className="m-0 text-text-muted">{text.excluded.none}</p>
        )}
        <Chips
          name={text.excluded.puzzle}
          words={excluded}
          disabled={!editable}
          onAllow={(w) => studio.run({ type: "allow", word: w })}
        />
        <Chips
          name={text.excluded.always}
          words={own.excluded}
          onAllow={ownWords.allow}
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (word.length < 2) return;
            studio.run({ type: "exclude", word });
            setAdding("");
          }}
        >
          <Input
            value={adding}
            aria-label={text.excluded.addLabel}
            placeholder={text.excluded.addLabel}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => setAdding(e.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            size="lg"
            disabled={!editable || word.length < 2}
          >
            {text.excluded.add}
          </Button>
        </form>
      </section>
      <p className="m-0 text-caption text-text-muted">
        {text.about({
          name: WORD_LIST.name,
          count: WORD_LIST.words.toLocaleString("en-US"),
          copyright: WORD_LIST.copyright,
          licence: WORD_LIST.licence,
        })}{" "}
        <a
          className="underline underline-offset-4"
          href={WORD_LIST.source}
          target="_blank"
          rel="noreferrer"
        >
          {text.source}
        </a>
      </p>
    </>
  );
}

function Chips({
  name,
  words,
  disabled = false,
  onAllow,
}: {
  name: string;
  words: readonly string[];
  disabled?: boolean;
  onAllow: (word: string) => void;
}): ReactNode {
  if (words.length === 0) return null;
  return (
    <div>
      <h4 className="m-0 mb-1 text-caption font-normal text-text-muted">
        {name}
      </h4>
      <ul className="flex flex-wrap gap-2">
        {words.map((word) => (
          <li key={word}>
            <Button
              variant="secondary"
              size="lg"
              disabled={disabled}
              aria-label={text.excluded.allow({ word })}
              title={text.excluded.allow({ word })}
              onClick={() => onAllow(word)}
            >
              {word}
              <span aria-hidden>×</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
