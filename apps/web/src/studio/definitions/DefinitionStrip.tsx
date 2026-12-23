// What an entry's answer means, in three lines at most, beside the place its clue is written. The
// box keeps one height while a definition loads and from entry to entry, so the clue field under
// it never moves.
import { useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { CapsLabel, cx } from "../../ui/primitives";
import type { DefinitionState } from "./definitionStore";
import { formLine, kindText } from "./definitionText";
import { senses } from "@crossy/definitions";
import type {
  Definition,
  DefinitionCoverage,
  SenseLine,
} from "@crossy/definitions";
import "./definitions.css";

const text = Copy.studioClues.definition;
const LINES = 3;

/** How the entry is written, when that is more than one word, and what it is a form of. */
export function headline(definition: Definition, brief = false): string | null {
  const reading = definition.reading?.text ?? "";
  const written = /[\s-]/.test(reading) ? reading : null;
  const form = formLine(definition, brief);
  return written !== null && form !== null
    ? `${written}, ${form}`
    : (written ?? form);
}

export function SenseText({
  sense,
}: {
  sense: SenseLine | Omit<SenseLine, "kind" | "headword" | "source">;
}) {
  const headword = "headword" in sense ? sense.headword : null;
  return (
    <>
      {sense.cautions.length > 0 && (
        <span className="mr-1 text-danger-text">
          {sense.cautions.join(", ")}
        </span>
      )}
      {sense.labels.length > 0 && (
        <span className="mr-1 text-text-muted italic">
          {sense.labels.join(", ")}
        </span>
      )}
      {headword !== null && <b className="mr-1 font-semibold">{headword}</b>}
      {sense.text}
    </>
  );
}

/** Nothing found, or nothing yet: what is missing, then what to do about it. */
export function NoDefinition({
  letters,
  state,
  coverage,
  onRetry,
  onLookUp,
}: {
  letters: string;
  state: DefinitionState;
  coverage: DefinitionCoverage | null;
  onRetry: () => void;
  /** Look up one word of a phrase. */
  onLookUp: (letters: string) => void;
}) {
  if (state.status === "loading")
    return (
      <p className="m-0 text-ui text-text-muted" role="status">
        {text.loading}
      </p>
    );
  if (state.status === "failed")
    return (
      <p className="m-0 flex flex-wrap items-baseline gap-2 text-ui text-text">
        {text.failed}
        <Button variant="quietLink" onClick={onRetry}>
          {text.retry}
        </Button>
      </p>
    );
  const reading = state.definition?.reading ?? null;
  const parts = reading?.text.split(/[\s-]+/) ?? [];
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-ui text-text">
        {text.none({
          answer: parts.length > 1 ? `“${reading!.text}”` : letters,
        })}{" "}
        {coverage?.complete === false && (
          <span className="text-text-muted">
            {text.sample({ count: coverage.words })}
          </span>
        )}
      </p>
      {parts.length > 1 && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-caption text-text-muted">
          {text.parts}
          {parts.map((part, i) => (
            <Button
              key={i}
              variant="secondary"
              size="sm"
              aria-label={text.part({ word: part })}
              onClick={() => onLookUp(part)}
            >
              {part}
            </Button>
          ))}
        </p>
      )}
    </div>
  );
}

export function DefinitionStrip({
  letters,
  state,
  coverage,
  shown,
  open,
  onOpen,
  onRetry,
  onLookUp,
  keyHint,
}: {
  letters: string;
  state: DefinitionState;
  coverage: DefinitionCoverage | null;
  /** The setting: show it without being asked. */
  shown: boolean;
  /** Whether the full definition is open beside it. */
  open: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onLookUp: (letters: string) => void;
  keyHint?: React.ReactNode;
}) {
  const [asked, setAsked] = useState<string | null>(null);
  const definition =
    state.status === "ready" && state.definition?.found === true
      ? state.definition
      : null;
  const visible = shown || asked === letters;
  const all = definition === null ? [] : senses(definition);
  const head = definition === null ? null : headline(definition);
  return (
    <section aria-label={text.title} className="sd-strip">
      <div className="flex min-h-6 items-center gap-2">
        <CapsLabel>{text.title}</CapsLabel>
        {visible && head !== null && (
          <span className="min-w-0 truncate text-ui text-text">{head}</span>
        )}
        <Button
          variant="quietLink"
          className="ml-auto"
          aria-expanded={visible ? open : undefined}
          onClick={visible ? onOpen : () => setAsked(letters)}
        >
          {visible ? text.all({ count: Math.max(1, all.length) }) : text.show}
        </Button>
        {keyHint}
      </div>
      {!visible ? null : definition === null ? (
        <NoDefinition
          letters={letters}
          state={state}
          coverage={coverage}
          onRetry={onRetry}
          onLookUp={onLookUp}
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {all.slice(0, LINES).map((sense, i) => (
            <li key={i} className="sd-row text-ui">
              <span className="text-text-muted">{kindText(sense.kind)}</span>
              <span
                title={sense.text}
                className={cx(
                  "text-text",
                  // One sense has room for three lines; three have one each.
                  all.length === 1 ? "line-clamp-3" : "truncate",
                )}
              >
                <SenseText sense={sense} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One line for a list of words: what the word is a form of, then its first sense. */
export function DefinitionLine({
  letters,
  state,
  card = false,
}: {
  letters: string;
  state: DefinitionState;
  /** On a card of its own: two lines, at the size of the clue beside it. */
  card?: boolean;
}) {
  const look = card
    ? "line-clamp-2 text-ui text-text"
    : "block truncate text-caption text-text-muted";
  if (state.status !== "ready") return null;
  const { definition } = state;
  const first = definition === null ? undefined : senses(definition)[0];
  if (definition === null || first === undefined)
    return (
      <span className={look}>
        {text.none({ answer: definition?.reading?.text ?? letters })}
      </span>
    );
  const head = headline(definition, true);
  return (
    <span className={look} title={first.text}>
      {definition.caution !== null && (
        <span className="mr-1 text-danger-text">{definition.caution}</span>
      )}
      {head !== null && `${head}: `}
      {first.text}
    </span>
  );
}
