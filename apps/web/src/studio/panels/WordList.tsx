// Word list: look through every word autofill can use, and say which it may not.
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ListRow, ListRowEnd } from "@/components/ui/list-row";
import { Switch } from "@/components/ui/switch";
import { useSource } from "../../grid/source";
import {
  WORD_LIST,
  nameOf,
  otherWords,
  spellIn,
  tagOf,
} from "@crossy/studio-desk";
import { usePreferences, useStudio } from "../contracts";
import type { EntryView, FoundWords, PanelProps } from "../contracts";
import { AutofillOptionsButton } from "./AutofillOptions";
import { WordListState } from "./FillRun";
import { useOwnWords } from "./useOwnWords";
import { useSelected } from "./useSelected";
import { FieldWithButton } from "../parts/FieldWithButton";
import { PanelHead, SectionHead } from "../parts/Head";
import { ExcludeButton, WordLetters } from "./wordRow";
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
        <PanelHead>{Copy.studio.panels.wordList.title}</PanelHead>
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
      <ListRow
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
        <WordLetters>{word}</WordLetters>
        <ListRowEnd>{score}</ListRowEnd>
      </ListRow>
      <ExcludeButton
        word={word}
        disabled={!editable}
        oneLine
        onExclude={() => studio.run({ type: "exclude", word })}
      />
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
  const { ownWords } = services;
  const excluded = useStudio(studio, (s) => s.document.autofill.excluded);
  const editable = useStudio(studio, (s) => s.editable);
  const own = useOwnWords(ownWords);
  const [adding, setAdding] = useState("");
  const word = adding.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (
    <>
      <section className="flex flex-col items-start gap-1">
        <AutofillOptionsButton {...{ studio, services }} />
        <p className="m-0 text-caption text-text-muted">{text.optionsHint}</p>
      </section>
      <section className="flex flex-col gap-2">
        <SectionHead>{text.excluded.title}</SectionHead>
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
        <FieldWithButton
          label={text.excluded.addLabel}
          placeholder={text.excluded.addLabel}
          button={text.excluded.add}
          value={adding}
          onType={setAdding}
          ready={word.length >= 2}
          disabled={!editable}
          autoCapitalize="characters"
          spellCheck={false}
          onPress={() => {
            studio.run({ type: "exclude", word });
            setAdding("");
          }}
        />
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
