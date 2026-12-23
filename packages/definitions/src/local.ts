// Definitions for a service, from the one file in this repository. It reads as the browser does, so both
// say the same of a word, and it asks nobody. The file is opened on the first word anyone asks about.
import { readFileSync } from "node:fs";
import { PACK, unpack, type Files } from "./pack";
import { createStaticDefinitionSource } from "./staticSource";
import type { DefinitionSource } from "./types";

export function createLocalDefinitionSource(): DefinitionSource {
  let files: Files | null = null;
  return createStaticDefinitionSource({
    base: "",
    load(url) {
      files ??= unpack(readFileSync(PACK));
      const file = files.get(url.slice(1));
      return Promise.resolve(
        file === undefined
          ? new Response(null, { status: 404 })
          : new Response(Buffer.from(file)),
      );
    },
  });
}
