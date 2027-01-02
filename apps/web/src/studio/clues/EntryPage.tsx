// One entry: what its answer means, the clue in the field with its warnings beside it, its other
// drafts, saved clues for the same answer, and what the maker notes about it.
import { useId, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { DefinitionStrip } from "../definitions/DefinitionStrip";
import { isMacPlatform } from "../../shortcuts/chords";
import { joinList } from "../../ui/listJoin";
import {
  canBeFinal,
  hasText,
  isFinal,
  offeredClue,
  plainText,
  recordOf,
  runsOf,
  seeClue,
  writtenForm,
} from "@crossy/clues";
import type { AnswerRecord, EntryView, Letters } from "@crossy/clues";
import { ClueField, type ClueFieldHandle } from "./ClueField";
import { nameOf as entryName, offersFrom } from "@crossy/studio-desk";
import { ClueLine } from "./marks";
import { useNaming } from "./naming";
import { SavedClueRow } from "./SavedClues";
import { useClueDesk } from "./useClueDesk";
import { Warnings } from "./Warnings";
import { AboutAnswer } from "./AboutAnswer";
import { DifficultyChoice } from "./DifficultyChoice";
import { Drafts } from "./Drafts";
import { PanelHead, SectionHead } from "../parts/Head";
import "./clues.css";

const text = Copy.studioClues;
const mac = (): boolean =>
  typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent);

/** A press on what acts on the clue in hand leaves the caret in it, so a phone's keyboard stays up
 * from one clue to the next. */
const keepField = (event: MouseEvent): void => {
  if ((document.activeElement as HTMLElement | null)?.isContentEditable)
    event.preventDefault();
};

/** The keys that press a button, in the button, on a device with a keyboard. */
function Keys({ alt = false, name }: { alt?: boolean; name: string }) {
  const onMac = mac();
  const first = alt ? (onMac ? "⌥" : "Alt+") : onMac ? "⌘" : "Ctrl+";
  return (
    <kbd
      aria-hidden
      className="hidden font-sans text-caption font-normal opacity-80 pointer-fine:inline"
    >
      {first}
      {name}
    </kbd>
  );
}

export function EntryPage({
  definitionOpen,
  onDefinition,
  context,
  beside,
}: {
  /** Whether the full definition is open beside the page. */
  definitionOpen: boolean;
  /** Open or close it, on a word of the maker's choosing or on the answer. */
  onDefinition: (letters?: string) => void;
  /** What sits under the entry's name in place of the definition: one line of it, or the phone's row
   * of cards. */
  context?: ReactNode;
  /** The crossing entries, where they have no column of their own. */
  beside?: ReactNode;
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
      <PanelHead
        letters={written?.words.join(" ") ?? entry.pattern}
        fact={text.entry.position({ index: position, total: entries.length })}
      >
        {entryName(entry)}
      </PanelHead>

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
          <DifficultyChoice />
          <Drafts record={record} onUse={() => field.current?.focus()} />
          <Saved letters={letters} record={record} />
          {beside}
          <AboutAnswer
            key={letters}
            index={current}
            entry={entry}
            letters={letters}
            record={record}
            written={written}
          />
        </>
      )}
    </article>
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
  const { clue, act, numbers, editable } = desk;
  const notesId = useId();
  const naming = useNaming({
    ask: desk.ask,
    entry,
    field: fieldRef,
    editable,
  });
  const warnings =
    clue === null ? [] : (desk.warnings[desk.current ?? -1] ?? []);
  const final = clue !== null && isFinal(record, clue);
  const suggested = clue !== null && !clue.accepted;
  const aside = final
    ? text.state.final
    : suggested
      ? text.state.suggested
      : null;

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
          {suggested && (
            <p className="m-0 text-ui text-text">
              {text.field.suggested({
                source: clue.source === "import" ? "imported" : clue.source,
              })}
            </p>
          )}
          <RestOfAnswer entry={entry} />
          <Warnings warnings={warnings} />
        </div>
      </div>
      <div
        className="flex flex-wrap items-center gap-2"
        onMouseDown={keepField}
      >
        {suggested ? (
          <Button
            size="lg"
            disabled={!editable || !hasText(clue)}
            onClick={act.accept}
          >
            {text.field.accept}
            <Keys name="↵" />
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
            <Keys name="↵" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="lg"
          disabled={!editable || clue === null}
          onClick={act.startDraft}
        >
          {text.field.addDraft}
        </Button>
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
      <SectionHead>{text.saved.forThis}</SectionHead>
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

/** The buttons under the page: along the list, and to the next entry that needs a clue. */
export function EntrySteps({ list }: { list?: ReactNode }) {
  const { act, counts } = useClueDesk();
  const left = counts.noClue + counts.suggested;
  return (
    <nav
      aria-label={text.list.label}
      onMouseDown={keepField}
      className="sc-steps flex flex-wrap items-center gap-2 border-t border-border bg-panel px-4 py-2"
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
    </nav>
  );
}
