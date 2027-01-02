// One theme entry: a line with its length and where it is. Pressed, it opens in its place, with its
// spelling to correct, places to put it, and what a maker sets now and then.
import { useEffect, useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { lettersOf } from "@crossy/studio";
import { goToEntry, nameOf, tagOf } from "@crossy/studio-desk";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ListRow,
  ListRowEnd,
  ListRowTag,
  ListRowText,
} from "@/components/ui/list-row";
import { Switch } from "@/components/ui/switch";
import { InlineError } from "../../ui/settings/layout";
import { readWrittenForm } from "../clues";
import { useStudio } from "../contracts";
import type {
  AnswerRecord,
  EntryView,
  PanelProps,
  PuzzleView,
} from "../contracts";
import { plain } from "../written";
import { ThemePlaces } from "./ThemePlaces";

const text = Copy.studioWords.theme;

export interface ThemeRow {
  readonly letters: string;
  readonly record: AnswerRecord;
  /** Where it is, once it is in the grid. */
  readonly at: EntryView | undefined;
  /** No row or column has room for it. */
  readonly tooLong: boolean;
}

export const writtenOf = ({ record, letters }: ThemeRow): string =>
  record.answer ?? letters;

interface ThemeEntryProps extends Pick<PanelProps, "studio" | "services"> {
  row: ThemeRow;
  view: PuzzleView;
  /** The cursor is on it. */
  current: boolean;
  open: boolean;
  /** There is a grid to find a place in, so places are looked for at once. */
  offers: boolean;
  onOpen: (open: boolean) => void;
  ref?: Ref<HTMLLIElement> | undefined;
}

export function ThemeEntry(props: ThemeEntryProps) {
  // The line that is pressed gives way to the field, and the field to the line, so each takes the
  // keyboard from the other.
  const [wasOpen, setWasOpen] = useState(false);
  if (props.open) return <Opened {...props} />;
  return <Line {...props} focused={wasOpen} onPress={() => setWasOpen(true)} />;
}

function Line({
  studio,
  row,
  current,
  focused,
  onPress,
  onOpen,
  ref,
}: ThemeEntryProps & { focused: boolean; onPress: () => void }) {
  const { record, at, tooLong } = row;
  const notes = [
    record.revealer === true && text.revealer,
    record.required === false && text.optional,
  ].filter((note) => note !== false);
  return (
    <li ref={ref}>
      <ListRow
        autoFocus={focused}
        aria-current={current || undefined}
        aria-expanded={false}
        onClick={() => {
          if (at !== undefined) goToEntry(studio, at);
          onPress();
          onOpen(true);
        }}
      >
        <Where at={at} />
        <ListRowText
          className="wrap-anywhere"
          note={
            tooLong || notes.length > 0 ? (
              <>
                {tooLong && <TooLong />}
                {notes.length > 0 && (
                  <span className="block">{notes.join(" · ")}</span>
                )}
              </>
            ) : null
          }
        >
          {writtenOf(row)}
        </ListRowText>
        <Length of={row} />
        <ChevronDownIcon
          className="mt-0.5 flex-none self-start text-text-muted"
          aria-hidden
        />
      </ListRow>
    </li>
  );
}

const Where = ({ at }: Pick<ThemeRow, "at">) =>
  at === undefined ? null : (
    <ListRowTag>
      <span aria-hidden>{tagOf(at)}</span>
      <span className="sr-only">{text.inGrid({ entry: nameOf(at) })}</span>
    </ListRowTag>
  );

const Length = ({ of: { letters } }: { of: ThemeRow }) => (
  <ListRowEnd>
    <span aria-hidden>{letters.length}</span>
    <span className="sr-only">
      {Copy.studioWords.entry.length({ count: letters.length })}
    </span>
  </ListRowEnd>
);

/** No grid can be built until this is dealt with. */
const TooLong = () => (
  <span className="block text-caption text-(--warning-ink)">
    {text.tooLong}
  </span>
);

function Opened({
  studio,
  services,
  row,
  view,
  offers,
  onOpen,
  ref,
}: ThemeEntryProps) {
  const editable = useStudio(studio, (s) => s.editable);
  const { letters, at, tooLong } = row;
  const head = useRef<HTMLDivElement>(null);
  // What opens under a line near the foot comes up into sight.
  useEffect(() => {
    head.current?.parentElement?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <li
      ref={ref}
      className="-mx-2 my-1 scroll-mb-9 flex flex-col gap-3 rounded-4 bg-fill-quiet p-2 text-ui"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.stopPropagation();
        onOpen(false);
      }}
    >
      <div ref={head} className="flex items-baseline gap-2">
        <Where at={at} />
        <Spelling {...{ studio, row, editable }} />
        <Length of={row} />
        <button
          type="button"
          className="hit-target self-center rounded-2 text-text-muted outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          autoFocus
          aria-expanded
          aria-label={writtenOf(row)}
          onClick={() => onOpen(false)}
        >
          <ChevronUpIcon aria-hidden />
        </button>
      </div>
      {tooLong && <TooLong />}
      {at === undefined && !tooLong && (
        <Places offers={offers}>
          <ThemePlaces
            {...{ studio, letters, view, editable }}
            autofill={services.autofill}
            onPlaced={() => onOpen(false)}
          />
        </Places>
      )}
      <Choices {...{ studio, row, editable }} />
    </li>
  );
}

/** Before there is a grid everything fits everywhere, so places wait to be asked for. */
function Places({
  offers,
  children,
}: {
  offers: boolean;
  children: ReactNode;
}) {
  const [asked, setAsked] = useState(false);
  if (offers || asked) return children;
  return (
    <div>
      <Button variant="secondary" onClick={() => setAsked(true)}>
        {text.find}
      </Button>
    </div>
  );
}

type Parts = Pick<PanelProps, "studio"> & { row: ThemeRow; editable: boolean };

function Choices({ studio, row: { letters, record }, editable }: Parts) {
  const set = (fields: { required?: boolean; revealer?: true | null }): void =>
    studio.run({ type: "setAnswer", letters, fields });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Label>
        <Switch
          checked={record.required !== false}
          disabled={!editable}
          onCheckedChange={(required) => set({ required })}
        />
        {text.required}
      </Label>
      <Label>
        <Switch
          checked={record.revealer === true}
          disabled={!editable}
          onCheckedChange={(on) => set({ revealer: on ? true : null })}
        />
        {text.revealer}
      </Label>
      <Button
        variant="secondary"
        className="ml-auto"
        disabled={!editable}
        aria-label={text.remove({ answer: letters })}
        onClick={() => studio.run({ type: "removeThemeEntry", letters })}
      >
        {text.removeShort}
      </Button>
    </div>
  );
}

/** The answer with its spaces and accents, corrected in place. It must spell the same letters. */
function Spelling({ studio, row, editable }: Parts) {
  const { letters } = row;
  const [typed, setTyped] = useState<string | null>(null);
  const form = typed === null ? null : readWrittenForm(letters, typed);
  const wrong = form !== null && !form.ok;
  const save = (): void => {
    if (form?.ok === true)
      studio.run({
        type: "setAnswer",
        letters,
        fields: { answer: form.answer },
      });
    if (!wrong) setTyped(null);
  };
  return (
    <div className="min-w-0 flex-1">
      <div className="rounded-3 bg-panel">
        <Input
          value={typed ?? writtenOf(row)}
          aria-label={text.written({ answer: letters })}
          aria-invalid={wrong || undefined}
          autoComplete="off"
          disabled={!editable}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            // The first takes back what was typed, and the next closes the entry.
            else if (e.key === "Escape" && typed !== null) setTyped(null);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
      </div>
      <InlineError
        message={
          wrong
            ? text.writtenWrong({
                typed: lettersOf(plain(typed!)),
                answer: letters,
              })
            : null
        }
      />
    </div>
  );
}
