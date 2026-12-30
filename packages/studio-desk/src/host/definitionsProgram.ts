// What words mean, as an app looks them up: the desk asks for a word's letters, and the answer comes from
// the set of files in packages/definitions, which the app has and reads. A file is some hundred
// kilobytes, and a whole puzzle asks for dozens, so this runs beside the filler, away from the desk.
import { createStaticDefinitionSource } from "@crossy/definitions";
import { write } from "./json";

export interface DefinitionsOutside {
  /** Read this file of the set, such as "index.json", and answer with `file`. */
  want(path: string): void;
  /** Carry this to the desk, as `hear("definition", text)`. */
  answer(text: string): void;
}
export interface DefinitionsProgram {
  /** What the desk told as "define". */
  look(letters: string): void;
  /** The text of a file, or null when it cannot be read. Each is asked for once. */
  file(path: string, text: string | null): void;
}

export function createDefinitionsProgram({
  want,
  answer,
}: DefinitionsOutside): DefinitionsProgram {
  const waiting = new Map<string, (text: string | null) => void>();
  const source = createStaticDefinitionSource({
    base: "",
    load: (url) =>
      new Promise((come) => {
        const path = url.slice(1);
        waiting.set(path, (text) =>
          come({
            ok: text !== null,
            status: text === null ? 404 : 200,
            json: () => Promise.resolve(JSON.parse(text!)),
          }),
        );
        want(path);
      }),
  });
  return {
    look: (letters) =>
      void source.lookup(letters).then(
        (definition) => answer(write({ letters, definition })),
        () => answer(write({ letters })),
      ),
    file(path, text) {
      waiting.get(path)?.(text);
      waiting.delete(path);
    },
  };
}
