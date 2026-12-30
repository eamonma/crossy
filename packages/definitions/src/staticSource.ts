// Definitions from files on this site, one small file for each source and first letters
// (definitionSet.ts says which). A request says "TA" and never "TAROT", and it goes nowhere else, so nobody
// learns what is in a puzzle that is not published (INV-S11). One file per source keeps each
// license with its own text.
import { DEFINITION_FILES } from "./definitionSet";
import { buildDefinition, type DefinitionParts } from "./meaning";
import type { DefinitionCoverage, DefinitionSource } from "./types";

type Shard = "o" | "w" | "n" | "r";
const SHARDS: readonly Shard[] = ["o", "w", "n", "r"];
interface Index extends DefinitionCoverage {
  /** Where the entries behind some first letters are many, they are in parts, "CO-1", "CO-2" and so
   * on, the same in every folder. Each part after the first starts at one of these, in ASCII order. */
  readonly cuts?: Readonly<Record<string, readonly string[]>>;
  /** How many first letters name a file, and which files exist. `len` 0 is one file, "all". */
  readonly shards: Partial<
    Record<Shard, { readonly len: number; readonly files: readonly string[] }>
  >;
}

/** The file that would hold `letters`, given the first letters that name it. */
function fileFor(letters: string, first: string, cuts: Index["cuts"]): string {
  const starts = cuts?.[first];
  if (starts === undefined) return first;
  return `${first}-${1 + starts.filter((start) => start <= letters).length}`;
}

/** As much of a `Response` as is read here, so that this can be used where there is no page. */
interface Answer {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}
type Load = (url: string) => Promise<Answer>;

export function createStaticDefinitionSource({
  base = DEFINITION_FILES,
  load = (url) => (globalThis as unknown as { fetch: Load }).fetch(url),
}: {
  base?: string;
  load?: Load;
} = {}): DefinitionSource {
  const files = new Map<string, Promise<unknown>>();

  function read(path: string): Promise<unknown> {
    const known = files.get(path);
    if (known !== undefined) return known;
    const loading = load(`${base}/${path}`).then((response) => {
      if (!response.ok) throw new Error(`definitions: ${response.status}`);
      return response.json();
    });
    files.set(path, loading);
    loading.catch(() => files.delete(path)); // the next ask tries again
    return loading;
  }
  const index = (): Promise<Index> => read("index.json") as Promise<Index>;

  return {
    async lookup(letters) {
      const { shards, cuts } = await index();
      const found = await Promise.all(
        SHARDS.map(async (shard): Promise<readonly [Shard, unknown] | null> => {
          const about = shards[shard];
          if (about === undefined || letters.length <= about.len) return null;
          const name =
            about.len === 0
              ? "all"
              : fileFor(letters, letters.slice(0, about.len), cuts);
          if (!about.files.includes(name)) return null;
          const file = await read(`${shard}/${name}.json`);
          const entries = file as Record<string, unknown>;
          return Object.hasOwn(entries, letters)
            ? [shard, entries[letters]]
            : null;
        }),
      );
      const parts = Object.fromEntries(found.filter((x) => x !== null));
      return buildDefinition(letters, parts as DefinitionParts);
    },
    async coverage() {
      const { complete, words } = await index();
      return { complete, words };
    },
  };
}
