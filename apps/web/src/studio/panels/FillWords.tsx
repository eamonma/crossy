// The words that fit an entry. Each has been tried against the entries that cross it, and shows
// what it leaves them. Pointing at a word, or moving to it, shows it in the grid; choosing it puts
// it in.
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { CircleBackslashIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSource } from "../../grid/source";
import {
  entryIn,
  nameOf,
  namer,
  otherWords,
  samePlace,
  spellIn,
  tagOf,
} from "@crossy/studio-desk";
import { usePreferences, useStudio } from "../contracts";
import type {
  Candidate,
  EntryView,
  PanelProps,
  StudioStore,
} from "../contracts";
import { DefinitionLine, useDefinitions } from "../definitions";
import type { KnownDefinitions } from "../definitions";
import { useSurvey } from "./useSelected";

const text = Copy.studioWords;
/** Words asked for at first, and by each Show more words. */
const PAGE = 40;
/** So few words left is worth a colour. */
const FEW = 2;
/** Under this many words, there is nothing to narrow. */
const FILTER_FROM = 12;

let uses = 0;

/** What was typed, as a pattern as long as the entry: "ca" is every word that starts so. Null when it
 * is not one. */
export function patternOf(typed: string, length: number): string | null {
  const letters = typed.toUpperCase().replace(/[ .\-_]/g, "?");
  if (letters === "") return "?".repeat(length);
  if (!/^[A-Z?]+$/.test(letters) || letters.length > length) return null;
  return letters.padEnd(length, "?");
}

export function FillWords({
  studio,
  services,
  entry,
  asking,
  onUsed,
}: PanelProps & {
  entry: EntryView;
  /** The panel can be seen and autofill is not at work. */
  asking: boolean;
  /** A word went in, and this list may go with it. */
  onUsed: () => void;
}) {
  const { autofill } = services;
  const view = useStudio(studio, (s) => s.view);
  const editable = useStudio(studio, (s) => s.editable);
  const survey = useSurvey(autofill);
  const { question, list, status, behind } = useSource(autofill.words);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [bad, setBad] = useState(false);
  const [lastExcluded, setLastExcluded] = useState<string | null>(null);

  const { dir, row, col, letters } = entry;
  const length = entry.squares.reduce(
    (n, square) => n + (view.slices.letters.get(square)?.length ?? 1),
    0,
  );
  const like = patternOf(filter, length);
  // The words in place of the one that is there: only while it is.
  const without = useMemo(() => {
    const { view } = studio.read();
    const now = letters === null ? undefined : entryIn(view, { dir, row, col });
    return now === undefined ? undefined : otherWords(view, now).without;
  }, [studio, letters, dir, row, col]);

  useEffect(() => {
    if (!asking || like === null) return;
    autofill.askWords({
      entry: { dir, row, col },
      limit,
      ...(without !== undefined && { without }),
      ...(/[^?]/.test(like) && { like }),
    });
  }, [autofill, asking, like, limit, without, dir, row, col]);
  useEffect(() => () => autofill.askWords(null), [autofill]);

  const mine = question !== null && samePlace(question.entry, entry);
  const words = mine && like !== null ? list : [];
  const good = words.filter(
    ({ works, word }) => works !== "no" && word !== letters,
  );
  const rest = words.filter(
    ({ works, word }) => works === "no" && word !== letters,
  );
  const facts = survey?.entries.find(({ place }) => samePlace(place, entry));
  const total = facts?.remaining ?? facts?.wordsThatFit ?? null;
  const others = without !== undefined;

  const { showDefinitions } = usePreferences(services.preferences);
  const wanted = useMemo(
    () => (showDefinitions ? words.slice(0, 80).map(({ word }) => word) : []),
    [showDefinitions, words],
  );
  const { known } = useDefinitions(services.definitions, wanted);

  const use = (word: string): void => {
    studio.session.set({ trying: null });
    // One undo step, however many commands.
    const join = `word/${++uses}`;
    for (const command of otherWords(view, entry).put(word))
      studio.run(command, { join });
    onUsed();
  };
  const exclude = (word: string): void => {
    studio.session.set({ trying: null });
    studio.run({ type: "exclude", word });
    setLastExcluded(word);
  };

  if (survey === null) return null;
  const blocked =
    survey.fillable === "no" &&
    survey.stuck !== null &&
    !samePlace(survey.stuck, entry)
      ? survey.stuck
      : null;
  const looking = status === "looking" && words.length === 0;
  const matching = facts?.wordsThatFit ?? 0;
  const rows = (some: readonly Candidate[]) =>
    some.map((candidate) => (
      <WordRow
        key={candidate.word}
        {...{ studio, entry, candidate, known, use, exclude, editable }}
        nameEntry={namer(view, tagOf)}
      />
    ));
  return (
    <section
      aria-label={text.fill.wordsLabel({ entry: nameOf(entry) })}
      className="flex flex-col gap-2 text-ui"
    >
      {!others && total !== null && (
        <div>
          <h3 className="m-0 text-ui font-medium">
            {total === 0
              ? text.fill.noneFit
              : text.fill.count({ count: total })}
          </h3>
          {blocked !== null ? (
            <p className="m-0 text-text-muted">
              {text.fill.blocked({ entry: namer(view)(blocked) })}
            </p>
          ) : (
            total === 0 &&
            matching > 0 && (
              <p className="m-0 text-text-muted">{text.fill.noneWork}</p>
            )
          )}
        </div>
      )}
      {lastExcluded !== null && (
        <Excluded
          {...{ studio, services }}
          word={lastExcluded}
          onDone={() => setLastExcluded(null)}
        />
      )}
      {(filter !== "" || (total ?? 0) >= FILTER_FROM || others) && (
        <Input
          value={filter}
          aria-label={text.fill.filterLabel}
          placeholder={text.fill.filterHint}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={length}
          onChange={(e) => {
            setFilter(e.target.value);
            setLimit(PAGE);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && good.length > 0 && editable)
              use(good[0]!.word);
            else if (e.key === "ArrowDown") moveIn(e, 1);
            else return;
            e.preventDefault();
          }}
        />
      )}
      {looking && (
        <p className="m-0 text-text-muted" role="status">
          {text.fill.looking}
        </p>
      )}
      <ul data-words aria-busy={behind || undefined}>
        {rows(good)}
      </ul>
      {status === "done" && good.length === 0 && (
        <p className="m-0 text-text-muted" role="status">
          {rest.length > 1
            ? text.fill.noneOfFirst({ count: rest.length })
            : filter !== "" &&
              text.fill.filterNone({ letters: like ?? filter.toUpperCase() })}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {status === "done" && good.length >= limit && (
          <Button variant="quietLink" onClick={() => setLimit(limit + PAGE)}>
            {text.fill.moreWords}
          </Button>
        )}
        {rest.length > 0 && (
          <Button
            variant="quietLink"
            aria-expanded={bad}
            onClick={() => setBad(!bad)}
          >
            {bad
              ? text.fill.hideBad
              : text.fill.showBad({ count: rest.length })}
          </Button>
        )}
      </div>
      {bad && rest.length > 0 && <ul data-words>{rows(rest)}</ul>}
    </section>
  );
}

/** Move between words with the arrows, from the field above them too. */
function moveIn(e: KeyboardEvent<HTMLElement>, by: 1 | -1): void {
  const section = e.currentTarget.closest("section");
  const words = [
    ...(section?.querySelectorAll<HTMLElement>(".sw-word-use") ?? []),
  ];
  const at = words.indexOf(document.activeElement as HTMLElement);
  if (at === 0 && by === -1) section?.querySelector("input")?.focus();
  else words[at + by]?.focus();
}

function WordRow({
  studio,
  entry,
  candidate,
  known,
  nameEntry,
  use,
  exclude,
  editable,
}: {
  studio: StudioStore;
  entry: EntryView;
  candidate: Candidate;
  known: KnownDefinitions;
  nameEntry: ReturnType<typeof namer>;
  use: (word: string) => void;
  exclude: (word: string) => void;
  editable: boolean;
}) {
  const { word, score, works, leaves } = candidate;
  const [trying, setTrying] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const show = (): void => {
    const { view, editable } = studio.read();
    if (!editable) return;
    setTrying(true);
    studio.session.set({
      trying: { squares: entry.squares, values: spellIn(view, entry, word) },
    });
  };
  const hide = (): void => {
    setTrying(false);
    studio.session.set({ trying: null });
  };
  // A row that goes, because it was excluded or the list moved on, takes its letters with it.
  const latest = useRef(trying);
  useEffect(() => {
    latest.current = trying;
  }, [trying]);
  useEffect(
    () => () => {
      if (latest.current) studio.session.set({ trying: null });
    },
    [studio],
  );
  // The first tap shows a word in the grid, and the next puts it in: a finger has no hover.
  const [tapped, setTapped] = useState(false);
  const choose = (e: MouseEvent): void => {
    const touch =
      (e.nativeEvent as unknown as PointerEvent).pointerType === "touch";
    if (touch && !tapped) {
      setTapped(true);
      return show();
    }
    use(word);
  };
  return (
    <li
      ref={row}
      className="sw-word"
      data-trying={trying || undefined}
      onPointerEnter={(e) => e.pointerType !== "touch" && show()}
      onPointerLeave={(e) =>
        e.pointerType !== "touch" &&
        !row.current?.contains(document.activeElement) &&
        hide()
      }
      onFocus={show}
      onBlur={(e) => {
        if (row.current?.contains(e.relatedTarget)) return;
        setTapped(false);
        hide();
      }}
      onKeyDown={(e) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (by === undefined) return;
        e.preventDefault();
        moveIn(e, by as 1 | -1);
      }}
    >
      <button
        type="button"
        className="sw-word-use"
        disabled={!editable}
        onClick={choose}
      >
        <span className="sw-word-letters">{word}</span>
        <span
          className="sw-word-note"
          data-few={
            (works !== "no" && leaves !== undefined && leaves.words <= FEW) ||
            undefined
          }
        >
          {noteOf(candidate, nameEntry)}
        </span>
        <span className="sw-word-works">
          {works === "yes" && text.fill.works}
        </span>
        <span className="sw-word-score" aria-hidden>
          {score}
        </span>
        <span className="sr-only">{text.fill.score({ score })}</span>
        {known.ready(word)?.found === true && (
          <span className="sw-word-means">
            <DefinitionLine letters={word} state={known.get(word)} />
          </span>
        )}
      </button>
      <span className="sw-word-more">
        <Button
          variant="ghost"
          size="icon"
          aria-label={text.fill.exclude({ word })}
          title={text.fill.exclude({ word })}
          disabled={!editable}
          onClick={() => exclude(word)}
        >
          <CircleBackslashIcon aria-hidden />
        </Button>
      </span>
    </li>
  );
}

/** What a word does to the entries that cross it. */
export function noteOf(
  { works, leaves, stuck, trouble }: Candidate,
  nameEntry: ReturnType<typeof namer>,
): string {
  if (works === "no") {
    if (trouble?.kind === "repeated")
      return text.fill.repeated({ word: trouble.word });
    if (trouble?.kind === "tried" || stuck === undefined)
      return text.fill.doesNotWork;
    return text.fill.stuck({ entry: nameEntry(stuck) });
  }
  if (leaves === undefined) return "";
  const entry = nameEntry(leaves.entry);
  return leaves.only !== null
    ? text.fill.leavesOnly({ entry, word: leaves.only })
    : text.fill.leaves({ entry, count: leaves.words });
}

function Excluded({
  studio,
  services,
  word,
  onDone,
}: Pick<PanelProps, "studio" | "services"> & {
  word: string;
  onDone: () => void;
}) {
  const [always, setAlways] = useState(false);
  return (
    <p className="m-0 flex flex-wrap items-baseline gap-x-3" role="status">
      {always
        ? text.fill.excludedAlways({ word })
        : text.fill.excluded({ word })}
      {!always && (
        <Button
          variant="quietLink"
          onClick={() => {
            services.ownWords.exclude(word);
            setAlways(true);
          }}
        >
          {text.fill.excludeAlways}
        </Button>
      )}
      <Button
        variant="quietLink"
        onClick={() => {
          services.ownWords.allow(word);
          studio.run({ type: "allow", word });
          onDone();
        }}
      >
        {text.undo}
      </Button>
    </p>
  );
}
