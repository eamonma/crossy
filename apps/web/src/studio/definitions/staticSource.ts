// Definitions from files on this site, one small file for each source and first letters
// (public/definitions). A request says "T" and never "TAROT", and it goes nowhere else, so nobody
// learns what is in a puzzle that is not published (INV-S11). One file per source keeps each
// license with its own text.
import { buildDefinition, type DefinitionParts } from "./meaning";
import type { DefinitionCoverage, DefinitionSource } from "./types";

/** The sample that ships today: 505 entries. The full set has the same layout. */
export const DEFINITION_FILES = "/definitions/sample-1";

type Shard = "o" | "w" | "n" | "r";
const SHARDS: readonly Shard[] = ["o", "w", "n", "r"];
interface Index extends DefinitionCoverage {
  /** How many first letters name a file, and which files exist. `len` 0 is one file, "all". */
  readonly shards: Partial<
    Record<Shard, { readonly len: number; readonly files: readonly string[] }>
  >;
}

export function createStaticDefinitionSource({
  base = DEFINITION_FILES,
  load = (url) => globalThis.fetch(url),
}: {
  base?: string;
  load?: (url: string) => Promise<Response>;
} = {}): DefinitionSource {
  const files = new Map<string, Promise<unknown>>();

  function read(path: string): Promise<unknown> {
    const known = files.get(path);
    if (known !== undefined) return known;
    const loading = load(`${base}/${path}`).then((response) => {
      if (!response.ok) throw new Error(`definitions: ${response.status}`);
      return response.json() as Promise<unknown>;
    });
    files.set(path, loading);
    loading.catch(() => files.delete(path)); // the next ask tries again
    return loading;
  }
  const index = (): Promise<Index> => read("index.json") as Promise<Index>;

  return {
    async lookup(letters) {
      const { shards } = await index();
      const found = await Promise.all(
        SHARDS.map(async (shard): Promise<readonly [Shard, unknown] | null> => {
          const about = shards[shard];
          if (about === undefined || letters.length <= about.len) return null;
          const name = about.len === 0 ? "all" : letters.slice(0, about.len);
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
