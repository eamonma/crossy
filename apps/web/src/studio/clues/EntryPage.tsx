// One entry: what its answer means, the clue in the field with its warnings beside it, its other
// drafts, saved clues for the same answer, and what the maker notes about it.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import {
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
} from "@radix-ui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DefinitionStrip } from "../definitions/DefinitionStrip";
import { Keycap } from "../../reactions/Keycap";
import { isMacPlatform } from "../../shortcuts/chords";
import { joinList } from "../../ui/listJoin";
import { CapsLabel, cx } from "../../ui/primitives";
import {
  canBeFinal,
  hasText,
  isFinal,
  offeredClue,
  readWrittenForm,
  recordOf,
  wordLengths,
  writtenForm,
  type WrittenForm,
} from "./answers";
import { ClueField, type ClueFieldHandle } from "./ClueField";
import { offersFrom } from "./clueBook";
import { plainText, runsOf } from "./clueText";
import { ClueLine, difficultyText, StateMark } from "./marks";
import type { AnswerRecord, Clue, EntryView, Letters } from "./model";
import { useNaming } from "./naming";
import { SavedClueRow } from "./SavedClues";
import { seeClue } from "./splits";
import { themeReferences, useClueDesk } from "./useClueDesk";
import { entryName } from "./warningText";
import { Warnings } from "./Warnings";
import "./clues.css";
import { Figures } from "../Figures";

const text = Copy.studioClues;
const mac = (): boolean =>
  typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent);

/** A press on what acts on the clue in hand leaves the caret in it, so a phone's keyboard stays up
 * from one clue to the next. */
const keepField = (event: MouseEvent): void => {
  if ((document.activeElement as HTMLElement | null)?.isContentEditable)
    event.preventDefault();
};

/** A key beside the button it presses, on a device with a keyboard. */
function Keys({ alt = false, name }: { alt?: boolean; name: string }) {
  const onMac = mac();
  const first = alt ? (onMac ? "⌥" : "Alt") : onMac ? "⌘" : "Ctrl";
  return (
    <span aria-hidden className="sc-keys">
      <Keycap>{first}</Keycap>
      <Keycap>{name}</Keycap>
    </span>
  );
}

export function EntryPage({
  definitionOpen,
  onDefinition,
  context,
  foot,
}: {
  /** Whether the full definition is open beside the page. */
  definitionOpen: boolean;
  /** Open or close it, on a word of the maker's choosing or on the answer. */
  onDefinition: (letters?: string) => void;
  /** What sits under the entry's name in place of the definition: the phone's row of cards. */
  context?: ReactNode;
  /** After everything else on the page. */
  foot?: ReactNode;
}) {
  const desk = useClueDesk();
  const { entries, answers, current, act, groups, known, preferences } = desk;
  const field = useRef<ClueFieldHandle>(null);
  const page = useRef<HTMLElement>(null);
  // Another entry is read from its name down.
  useLayoutEffect(() => {
    page.current?.parentElement?.scrollTo?.({ top: 0 });
  }, [current]);
  const entry = current === null ? null : entries[current]!;

  if (entry === null || current === null)
    return <p className="m-0 p-5 text-ui text-text-muted">{text.entry.none}</p>;

  const record = recordOf(answers, entry);
  const letters = entry.letters;
  const written =
    letters === null
      ? null
      : writtenForm(letters, { record, definition: known.ready(letters) });
  const position =
    groups.flatMap((group) => group.entries).indexOf(current) + 1;

  function onKeyDown(event: KeyboardEvent): void {
    const mod = mac() ? event.metaKey : event.ctrlKey;
    const inField = (event.target as HTMLElement).isContentEditable;
    let done = true;
    if (event.key === "Enter" && inField && !event.nativeEvent.isComposing) {
      if (mod) {
        if (desk.clue !== null && !desk.clue.accepted) act.accept();
        else if (act.markFinal()) act.nextWithoutClue();
      } else if (event.altKey) act.startDraft();
      else act.step(event.shiftKey ? -1 : 1);
    } else if (event.altKey && !mod && event.code === "KeyN")
      act.nextWithoutClue();
    else if (event.altKey && !mod && event.code === "KeyD") onDefinition();
    else if (event.altKey && !mod && event.code === "KeyG")
      desk.ask.wanted.set(letters !== null && desk.editable);
    else if (
      event.altKey &&
      inField &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")
    ) {
      const all = record?.clues ?? [];
      const at = all.findIndex((clue) => clue.id === desk.clue?.id);
      const by = event.key === "ArrowUp" ? -1 : 1;
      if (event.shiftKey) {
        if (desk.clue !== null) act.moveDraft(desk.clue.id, by);
        return event.preventDefault();
      }
      const to = all[(at + by + all.length) % Math.max(1, all.length)];
      if (to !== undefined) act.useDraft(to.id);
    } else done = false;
    if (done) event.preventDefault();
  }

  return (
    <article
      ref={page}
      aria-label={entryName(entry)}
      className="sc-page"
      onKeyDown={onKeyDown}
    >
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="m-0 font-sans text-lead font-semibold text-text">
            {entryName(entry)}
          </h2>
          <span className="text-ui text-text-muted">
            {wordLengths(written)?.join(", ") ??
              text.entry.letters({ count: entry.squares.length })}
          </span>
          {entry.revealer ? (
            <Badge variant="gold">{text.entry.revealer}</Badge>
          ) : (
            entry.themeEntry && (
              <Badge variant="gold">{text.entry.themeEntry}</Badge>
            )
          )}
          <span className="ml-auto text-ui text-text-muted">
            <Figures>
              {text.entry.position({ index: position, total: entries.length })}
            </Figures>
          </span>
        </div>
        <Answer pattern={entry.pattern} written={written} />
      </header>

      {letters === null ? (
        <p className="m-0 text-ui text-text">
          {text.entry.notFilled({ entry: entryName(entry) })}
        </p>
      ) : (
        <>
          {context ?? (
            <DefinitionStrip
              letters={letters}
              state={known.get(letters)}
              coverage={known.coverage}
              shown={preferences.showDefinitions}
              open={definitionOpen}
              onOpen={() => onDefinition()}
              onRetry={() => act.wantDefinitions([letters])}
              onLookUp={onDefinition}
              keyHint={<Keys alt name="D" />}
            />
          )}
          <Kept entry={entry} />
          <Write
            fieldRef={field}
            entry={entry}
            letters={letters}
            record={record}
          />
          <Drafts record={record} onUse={() => field.current?.focus()} />
          <Saved letters={letters} record={record} />
          <About
            key={letters}
            index={current}
            entry={entry}
            letters={letters}
            record={record}
            written={written}
          />
        </>
      )}
      {foot}
    </article>
  );
}

/** The answer in squares, with a gap where its spaces are. */
function Answer({
  pattern,
  written,
}: {
  pattern: string;
  written: WrittenForm | null;
}) {
  const gaps = new Set<number>();
  let at = 0;
  for (const word of written?.words.slice(0, -1) ?? []) {
    at += word.length;
    gaps.add(at);
  }
  return (
    <div className="sc-answer" role="img" aria-label={pattern}>
      {[...pattern].map((letter, i) => (
        <span key={i} data-gap={gaps.has(i) || undefined}>
          {letter === "?" ? "" : letter}
        </span>
      ))}
    </div>
  );
}

function Kept({ entry }: { entry: EntryView }) {
  const { answers, numbers, act, editable } = useClueDesk();
  const offered = offeredClue(answers, entry);
  if (offered === null) return null;
  return (
    <div className="flex flex-col gap-1 rounded-4 bg-fill-gold px-4 py-3 text-ui text-text">
      <p className="m-0">{text.kept.was({ answer: offered.letters })}</p>
      <p className="m-0 text-text-muted">
        <ClueLine clue={offered.clue} numbers={numbers} />
      </p>
      <div>
        <Button
          variant="secondary"
          size="lg"
          disabled={!editable}
          onClick={act.copyOffered}
        >
          {text.kept.use}
        </Button>
      </div>
    </div>
  );
}

function Write({
  fieldRef,
  entry,
  letters,
  record,
}: {
  fieldRef: React.RefObject<ClueFieldHandle | null>;
  entry: EntryView;
  letters: Letters;
  record: AnswerRecord | undefined;
}) {
  const desk = useClueDesk();
  const { clue, act, numbers, editable, startingDraft, printedLines } = desk;
  const notesId = useId();
  const naming = useNaming({
    ask: desk.ask,
    entry,
    field: fieldRef,
    editable,
  });
  const warnings =
    clue === null ? [] : (desk.warnings[desk.current ?? -1] ?? []);
  const total = (record?.clues.length ?? 0) + (startingDraft ? 1 : 0);
  const index = startingDraft
    ? total
    : (record?.clues.findIndex((c) => c.id === clue?.id) ?? 0) + 1;
  const final = clue !== null && isFinal(record, clue);
  const suggested = clue !== null && !clue.accepted;
  const aside = [
    total > 1 ? text.field.draftOf({ index, total }) : null,
    final ? text.state.final : null,
    suggested ? text.state.suggested : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");

  return (
    <>
      <div className="sc-write-row">
        <ClueField
          ref={fieldRef}
          label={text.field.label({ answer: letters })}
          aside={aside}
          describedBy={notesId}
          subject={`${entry.dir}-${entry.number}-${letters}-${clue?.id ?? ""}`}
          runs={clue === null ? NONE : runsOf(clue.parts, numbers)}
          readOnly={!editable}
          onChange={act.write}
          onLeave={() => {
            // The window can lose the keyboard while the field still has it.
            if (!document.activeElement?.matches(".sc-field")) naming.end();
            act.leave();
          }}
          onUndo={act.undo}
          onRedo={act.redo}
          onEnter={() => act.step(1)}
          onCaret={naming.onCaret}
          onTyped={naming.onTyped}
          onKey={naming.onKey}
          tool={
            <Button
              variant={naming.on ? "secondary" : "ghost"}
              aria-pressed={naming.on}
              disabled={!editable}
              // The caret stays in the clue.
              onMouseDown={(event) => event.preventDefault()}
              onClick={naming.toggle}
            >
              {text.naming.action}
              <Keys alt name="G" />
            </Button>
          }
        />
        <div id={notesId} className="sc-notes" aria-live="polite">
          {!editable && (
            <p className="m-0 text-ui text-text">{text.entry.readOnly}</p>
          )}
          {suggested && (
            <p className="m-0 text-ui text-text">
              {text.field.suggested({
                source: clue.source === "import" ? "imported" : clue.source,
              })}
            </p>
          )}
          <RestOfAnswer entry={entry} />
          <Warnings warnings={warnings} />
          {clue !== null && !suggested && warnings.length === 0 && (
            <p className="m-0 text-ui text-text-muted">
              {text.field.clean({
                lines: printedLines(plainText(clue.parts, numbers)),
              })}
            </p>
          )}
        </div>
      </div>
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-3"
        onMouseDown={keepField}
      >
        {suggested ? (
          <Button
            size="lg"
            disabled={!editable || !hasText(clue)}
            onClick={act.accept}
          >
            {text.field.accept}
          </Button>
        ) : final ? (
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onClick={act.changeToDraft}
          >
            {text.field.changeToDraft}
          </Button>
        ) : (
          <Button
            size="lg"
            disabled={!editable || clue === null || !canBeFinal(clue)}
            onClick={act.markFinal}
          >
            {text.field.markFinal}
          </Button>
        )}
        {!final && <Keys name="↵" />}
        <Button
          variant="ghost"
          size="lg"
          disabled={!editable || clue === null}
          onClick={act.startDraft}
        >
          {text.field.addDraft}
        </Button>
        <DifficultyChoice clue={clue} />
      </div>
    </>
  );
}
const NONE: never[] = [];

/** "With 122-Across, …": the clue for 122 Across, in one press, unless it has one. */
function RestOfAnswer({ entry }: { entry: EntryView }) {
  const { rest, act, editable } = useClueDesk();
  const { noClue, clued } = rest;
  const names = (some: readonly EntryView[]) => ({
    entries: joinList(some.map(entryName)),
    count: some.length,
  });
  if (noClue.length + clued.length === 0) return null;
  return (
    <div className="mb-3 flex flex-col items-start gap-2 text-ui text-text">
      {noClue.length > 0 && (
        <>
          <p className="m-0">{text.rest.noClue(names(noClue))}</p>
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onMouseDown={keepField}
            onClick={act.writeSee}
          >
            {text.rest.write({
              clue: plainText(seeClue(entry), () => entry.number),
              ...names(noClue),
            })}
          </Button>
        </>
      )}
      {clued.length > 0 && (
        <p className="m-0 text-text-muted">{text.rest.clued(names(clued))}</p>
      )}
    </div>
  );
}

function DifficultyChoice({ clue }: { clue: Clue | null }) {
  const { act, editable } = useClueDesk();
  return (
    <div
      role="group"
      aria-label={text.difficulty.label}
      className="sc-difficulty flex rounded-4 bg-sand-4 p-0.5"
    >
      {([1, 2, 3] as const).map((level) => {
        const on = clue?.difficulty === level;
        return (
          <button
            key={level}
            type="button"
            aria-pressed={on}
            disabled={!editable || clue === null}
            onClick={() => act.setDifficulty(on ? null : level)}
            className={cx(
              "sc-segment rounded-3 px-3 text-ui outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:opacity-50",
              on
                ? "bg-panel font-medium text-text shadow-sm"
                : "text-text-muted hover:text-text",
            )}
          >
            {difficultyText(level)}
          </button>
        );
      })}
    </div>
  );
}

function Drafts({
  record,
  onUse,
}: {
  record: AnswerRecord | undefined;
  onUse: () => void;
}) {
  const { clue, numbers, act, editable, startingDraft } = useClueDesk();
  const all = record?.clues ?? [];
  if (all.length + (startingDraft ? 1 : 0) < 2) return null;
  return (
    <section>
      <h3 className="m-0">
        <CapsLabel>{text.drafts.title}</CapsLabel>
      </h3>
      <ul className="m-0 mt-1 flex list-none flex-col p-0">
        {all.map((draft, i) => {
          const here = draft.id === clue?.id;
          const words = plainText(draft.parts, numbers) || text.drafts.empty;
          return (
            <li key={draft.id} className="flex items-center gap-2">
              <button
                type="button"
                aria-current={here || undefined}
                onClick={() => {
                  act.useDraft(draft.id);
                  onUse();
                }}
                className={cx(
                  "sc-row flex min-w-0 flex-1 items-center gap-2 rounded-3 px-2 py-2 text-left text-ui outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring",
                  here && "bg-fill-gold",
                )}
              >
                <StateMark
                  state={
                    !draft.accepted
                      ? "suggested"
                      : isFinal(record, draft)
                        ? "final"
                        : "draft"
                  }
                />
                <span className="min-w-0 truncate text-text">
                  {hasText(draft) ? (
                    <ClueLine clue={draft} numbers={numbers} />
                  ) : (
                    text.drafts.empty
                  )}
                </span>
              </button>
              {i > 0 && (
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={text.drafts.moveUp({ clue: words })}
                  disabled={!editable}
                  onClick={() => act.moveDraft(draft.id, -1)}
                >
                  <ArrowUpIcon />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={text.drafts.delete({ clue: words })}
                disabled={!editable}
                onClick={() => act.removeDraft(draft.id)}
              >
                <Cross2Icon />
              </Button>
            </li>
          );
        })}
        {startingDraft && (
          <li className="flex items-center gap-2 rounded-3 bg-fill-gold px-2 py-2 text-ui text-text-muted">
            <StateMark state="noClue" spoken={false} />
            {text.drafts.empty}
          </li>
        )}
      </ul>
    </section>
  );
}

function Saved({
  letters,
  record,
}: {
  letters: Letters;
  record: AnswerRecord | undefined;
}) {
  const { book, act, editable } = useClueDesk();
  const offers = offersFrom(book, letters, record);
  if (offers.length === 0) return null;
  return (
    <section>
      <h3 className="m-0">
        <CapsLabel>{text.saved.forThis}</CapsLabel>
      </h3>
      <ul className="m-0 mt-1 flex list-none flex-col p-0">
        {offers.map((saved, i) => (
          <SavedClueRow key={i} saved={saved}>
            <Button
              variant="secondary"
              size="lg"
              disabled={!editable}
              onClick={() => act.addSaved(saved)}
            >
              {text.saved.add}
            </Button>
          </SavedClueRow>
        ))}
      </ul>
    </section>
  );
}

/** What the maker says about the answer. */
function About({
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
  const others = themeReferences(entries, index).filter((p) => "ref" in p);

  return (
    <section className="sc-about">
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.form}>{text.written.label}</Label>
        <Input
          id={ids.form}
          value={form}
          placeholder={known?.from === "guess" ? undefined : known?.text}
          disabled={!editable}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={wrong}
          aria-describedby={ids.hint}
          onChange={(event) => {
            setForm(event.target.value);
            setWrong(false);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
        <p
          id={ids.hint}
          role={wrong ? "alert" : undefined}
          className={cx(
            "m-0 text-caption",
            wrong ? "text-danger-text" : "text-text-muted",
          )}
        >
          {wrong
            ? text.written.wrong({ answer: letters })
            : known?.from === "guess" && form === ""
              ? text.written.guess({ form: known.text })
              : text.written.hint}
          {!wrong && known?.from === "guess" && form === "" && (
            <Button
              variant="quietLink"
              className="ml-2"
              disabled={!editable}
              onClick={() => act.setWritten(known.text)}
            >
              {text.written.useGuess}
            </Button>
          )}
        </p>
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
        <p className="m-0 text-caption text-text-muted">{text.note.hint}</p>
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

/** The buttons under the page: along the list, and to the next entry that needs a clue. */
export function EntrySteps({ list }: { list?: ReactNode }) {
  const { act, counts } = useClueDesk();
  const left = counts.noClue + counts.suggested;
  return (
    <nav
      aria-label={text.list.label}
      onMouseDown={keepField}
      className="sc-steps flex items-center gap-2 border-t border-border bg-panel px-4 py-2"
    >
      {list}
      <Button
        variant="secondary"
        size="icon-lg"
        aria-label={text.entry.previous}
        onClick={() => act.step(-1)}
      >
        <ChevronLeftIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon-lg"
        aria-label={text.entry.next}
        onClick={() => act.step(1)}
      >
        <ChevronRightIcon />
      </Button>
      {left > 0 && (
        <Button variant="ghost" size="lg" onClick={() => act.nextWithoutClue()}>
          {text.entry.nextWithoutClue}
        </Button>
      )}
      <span className="sc-wide-only ml-auto text-caption text-text-muted">
        {left > 0 && <Figures>{text.entry.toWrite({ count: left })}</Figures>}
      </span>
    </nav>
  );
}
