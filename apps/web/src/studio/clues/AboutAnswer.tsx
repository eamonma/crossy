// What the maker says of a clue and its answer now and then: how hard the clue is, how the answer is written,
// a note for themselves, and what the answer is to the theme.
import { useEffect, useId, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedOption, SegmentedTrack } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { readWrittenForm } from "@crossy/clues";
import type {
  AnswerRecord,
  EntryView,
  Letters,
  WrittenForm,
} from "@crossy/clues";
import { themeReferences } from "@crossy/studio-desk";
import { difficultyText } from "./marks";
import { useClueDesk } from "./useClueDesk";

const text = Copy.studioClues;

export function AboutAnswer({
  index,
  entry,
  letters,
  record,
  written,
}: {
  index: number;
  entry: EntryView;
  letters: Letters;
  record: AnswerRecord | undefined;
  written: WrittenForm | null;
}) {
  const { act, editable, entries, stars } = useClueDesk();
  const ids = { form: useId(), note: useId(), hint: useId(), theme: useId() };
  const revealerId = useId();
  const saved = record?.answer ?? "";
  const [form, setForm] = useState(saved);
  const [wrong, setWrong] = useState(false);
  // An undo, or the theme entry switch, can change it from elsewhere.
  useEffect(() => {
    setForm(saved);
    setWrong(false);
  }, [saved]);
  const commit = (): void => {
    const read = readWrittenForm(letters, form);
    setWrong(!read.ok);
    if (!read.ok) return;
    if ((read.answer ?? "") !== saved) act.setWritten(read.answer);
    else setForm(saved);
  };
  const known = written !== null && written.from !== "maker" ? written : null;
  const guess = known?.from === "guess" && form === "" ? known.text : null;
  const others = themeReferences(entries, index).filter((p) => "ref" in p);

  return (
    <section className="sc-about">
      <DifficultyChoice />
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.form}>{text.written.label}</Label>
        <Input
          id={ids.form}
          value={form}
          // As it is taken to be written until the maker says otherwise.
          placeholder={
            known === null || known.from === "guess"
              ? letters.toLowerCase()
              : known.text
          }
          disabled={!editable}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={wrong}
          aria-describedby={wrong || guess !== null ? ids.hint : undefined}
          onChange={(event) => {
            setForm(event.target.value);
            setWrong(false);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
        {wrong ? (
          <p
            id={ids.hint}
            role="alert"
            className="m-0 text-caption text-danger-text"
          >
            {text.written.wrong({ answer: letters })}
          </p>
        ) : (
          guess !== null && (
            <p id={ids.hint} className="m-0 text-caption text-text-muted">
              {text.written.guess({ form: guess })}
              <Button
                variant="quietLink"
                className="ml-2"
                disabled={!editable}
                onClick={() => act.setWritten(guess)}
              >
                {text.written.useGuess}
              </Button>
            </p>
          )
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.note}>{text.note.label}</Label>
        <Input
          id={ids.note}
          value={record?.note ?? ""}
          disabled={!editable}
          autoComplete="off"
          onChange={(event) => act.setNote(event.target.value)}
        />
      </div>
      <div className="sc-switches">
        <Label htmlFor={ids.theme}>
          <Switch
            id={ids.theme}
            checked={entry.themeEntry}
            disabled={!editable}
            onCheckedChange={act.setThemeEntry}
          />
          {text.themeEntry.toggle}
        </Label>
        <Label htmlFor={revealerId}>
          <Switch
            id={revealerId}
            checked={entry.revealer}
            disabled={!editable}
            onCheckedChange={act.setRevealer}
          />
          {text.revealer.toggle}
        </Label>
        {entry.revealer && others.length > 0 && (
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onClick={act.addThemeReferences}
          >
            {text.revealer.addReferences({ count: others.length })}
          </Button>
        )}
        {entry.revealer && stars.without.length + stars.starred.length > 0 && (
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onClick={() => act.setStars(stars.without.length > 0)}
          >
            {stars.without.length > 0 ? text.stars.add : text.stars.remove}
          </Button>
        )}
      </div>
    </section>
  );
}

function DifficultyChoice() {
  const { act, clue, editable } = useClueDesk();
  const label = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span id={label} className="text-ui font-medium">
        {text.difficulty.label}
      </span>
      <SegmentedTrack
        role="group"
        aria-labelledby={label}
        className="flex-wrap"
      >
        {([1, 2, 3] as const).map((level) => {
          const on = clue?.difficulty === level;
          return (
            <SegmentedOption
              key={level}
              chosen={on}
              aria-pressed={on}
              disabled={!editable || clue === null}
              onClick={() => act.setDifficulty(on ? null : level)}
            >
              {difficultyText(level)}
            </SegmentedOption>
          );
        })}
      </SegmentedTrack>
    </div>
  );
}
