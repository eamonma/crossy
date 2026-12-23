// Who wrote the definitions and under what license. The two CC BY licenses ask for this wherever
// their text is shown: a short line under a definition, and the full credits here.
import { Copy } from "@crossy/copy/studio";
import { DEFINITION_FILES } from "@crossy/definitions";
import type { DefinitionSourceId } from "@crossy/definitions";

interface Credit {
  /** A proper name, the same in every language. */
  readonly name: string;
  readonly site: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly about: string;
}

const CREDITS: Readonly<Record<DefinitionSourceId, Credit>> = {
  wordnet: {
    name: "Open English WordNet",
    site: "https://en-word.net/",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    about: Copy.studioClues.sources.wordnet,
  },
  wiktionary: {
    name: "Wiktionary",
    site: "https://en.wiktionary.org/",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    about: Copy.studioClues.sources.wiktionary,
  },
  wikidata: {
    name: "Wikidata",
    site: "https://www.wikidata.org/",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    about: Copy.studioClues.sources.wikidata,
  },
};
const ALL: readonly DefinitionSourceId[] = [
  "wordnet",
  "wiktionary",
  "wikidata",
];

function Out({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4"
    >
      {children}
    </a>
  );
}

/** The line under a definition: each source it draws on, and its license. */
export function DefinitionCredits({
  sources,
}: {
  sources: readonly DefinitionSourceId[];
}) {
  return (
    <p className="m-0 flex flex-wrap gap-x-3 text-caption text-text-muted">
      {sources.map((id) => (
        <span key={id}>
          <Out href={CREDITS[id].site}>{CREDITS[id].name}</Out>{" "}
          <Out href={CREDITS[id].licenseUrl}>{CREDITS[id].license}</Out>
        </span>
      ))}
    </p>
  );
}

/** The full credits. */
export function DefinitionSources() {
  const text = Copy.studioClues.sources;
  return (
    <div className="flex flex-col gap-4 text-ui text-text">
      <p className="m-0 text-text-muted">{text.fetched}</p>
      {ALL.map((id) => {
        const credit = CREDITS[id];
        return (
          <div key={id}>
            <h3 className="m-0 text-ui font-semibold">
              <Out href={credit.site}>{credit.name}</Out>
            </h3>
            <p className="m-0 mt-1">{credit.about}</p>
            <p className="m-0 mt-1 text-text-muted">
              <Out href={credit.licenseUrl}>
                {text.license({ name: credit.license })}
              </Out>
            </p>
          </div>
        );
      })}
      <p className="m-0">
        <Out href={`${DEFINITION_FILES}/LICENSES.txt`}>{text.full}</Out>
      </p>
    </div>
  );
}
