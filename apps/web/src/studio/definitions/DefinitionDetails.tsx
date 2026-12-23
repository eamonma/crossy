// Everything the sources say about an answer, with their credits, a field to look up another word,
// and links to search elsewhere. The Studio sends the word nowhere itself; the links say they do.
import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { Copy } from "@crossy/copy/studio";
import { ArrowLeftIcon, Cross2Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy as Shared } from "@crossy/copy/web";
import { CapsLabel, Divider } from "../../ui/primitives";
import { DefinitionCredits } from "./DefinitionSources";
import { headline, NoDefinition, SenseText } from "./DefinitionStrip";
import type { KnownDefinitions } from "./definitionStore";
import { kindText } from "./definitionText";
import { spell } from "@crossy/definitions";
import type { Definition, DefinitionSourceId } from "@crossy/definitions";

const text = Copy.studioClues.definition;

const SITES = [
  ["Wiktionary", "https://en.wiktionary.org/w/index.php?search="],
  ["Wikipedia", "https://en.wikipedia.org/w/index.php?search="],
] as const;

const sourcesOf = (definition: Definition): DefinitionSourceId[] => [
  ...new Set([
    ...definition.groups.map((group) => group.source),
    ...(definition.names.length > 0 ? (["wikidata"] as const) : []),
  ]),
];

export function DefinitionDetails({
  letters,
  known,
  want,
  start,
  onClose,
}: {
  /** The entry's answer. */
  letters: string;
  known: KnownDefinitions;
  want: (letters: readonly string[]) => void;
  /** A word to open on, such as one part of a phrase. */
  start?: string | undefined;
  onClose: () => void;
}) {
  const [trail, setTrail] = useState<readonly string[]>(
    start === undefined ? [] : [start],
  );
  const [typed, setTyped] = useState("");
  const fieldId = useId();
  const word = trail.at(-1) ?? letters;
  useEffect(() => want([word]), [want, word]);

  const state = known.get(word);
  const definition = state.status === "ready" ? state.definition : null;
  const lookUp = (written: string): void => {
    const next = spell(written);
    if (next.length > 1 && next !== word) setTrail([...trail, next]);
  };
  function submit(event: FormEvent): void {
    event.preventDefault();
    lookUp(typed);
    setTyped("");
  }
  const query = encodeURIComponent(
    definition?.reading?.text ?? word.toLowerCase(),
  );
  const back = trail.at(-2) ?? letters;

  return (
    <section
      aria-label={text.title}
      className="flex flex-col gap-3 text-ui text-text"
    >
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            trail.length > 0 ? text.back({ answer: back }) : Shared.shell.close
          }
          onClick={() =>
            trail.length > 0 ? setTrail(trail.slice(0, -1)) : onClose()
          }
        >
          {trail.length > 0 ? <ArrowLeftIcon /> : <Cross2Icon />}
        </Button>
        <h3 className="m-0 text-body font-semibold">{word}</h3>
      </div>

      {definition === null || !definition.found ? (
        <NoDefinition
          letters={word}
          state={state}
          coverage={known.coverage}
          onRetry={() => want([word])}
          onLookUp={lookUp}
        />
      ) : (
        <>
          {headline(definition) !== null && (
            <p className="m-0">{headline(definition)}</p>
          )}
          {definition.groups.map((group, i) => (
            <div key={i}>
              <h4 className="m-0 text-ui font-normal">
                <span className="font-semibold">{group.headword}</span>{" "}
                <span className="text-text-muted">{kindText(group.kind)}</span>
              </h4>
              <Senses senses={group.senses} />
            </div>
          ))}
          {definition.names.map((name) => (
            <div key={name.item}>
              <h4 className="m-0 text-ui font-normal">
                <span className="font-semibold">{name.title}</span>{" "}
                <span className="text-text-muted">{kindText("name")}</span>
              </h4>
              <p className="m-0 mt-1">{name.text}</p>
            </div>
          ))}
          <DefinitionCredits sources={sourcesOf(definition)} />
        </>
      )}

      <Divider />
      <form onSubmit={submit} className="flex flex-col gap-1">
        <Label htmlFor={fieldId}>{text.lookUp}</Label>
        <div className="flex items-center gap-2">
          <Input
            id={fieldId}
            value={typed}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            onChange={(event) => setTyped(event.target.value)}
          />
          <Button type="submit" variant="secondary" size="lg">
            {text.lookUpButton}
          </Button>
        </div>
      </form>
      <div>
        <CapsLabel>{text.elsewhere}</CapsLabel>
        <p className="m-0 mt-1 flex gap-4">
          {SITES.map(([name, url]) => (
            <a
              key={name}
              href={url + query}
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-accent underline underline-offset-4"
            >
              {name}
            </a>
          ))}
        </p>
        <p className="m-0 mt-1 text-caption text-text-muted">
          {text.elsewhereNote}
        </p>
      </div>
    </section>
  );
}

function Senses({
  senses,
}: {
  senses: Definition["groups"][number]["senses"];
}) {
  return (
    <ol className="m-0 mt-1 flex list-decimal flex-col gap-1 pl-5 marker:text-text-muted">
      {senses.map((sense, i) => (
        <li key={i}>
          <SenseText sense={sense} />
        </li>
      ))}
    </ol>
  );
}
