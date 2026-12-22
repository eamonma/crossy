// Gets the definitions from the one file in the repository to the browser. A build unpacks them
// beside the bundle, already compressed (nginx serves them as they are, nginx/default.conf.template);
// the dev and preview servers answer from memory, so a fresh clone needs no step of its own.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
import { DEFINITION_FILES } from "../../src/studio/definitions/definitionSet";
import { PACK, unpack, zip, type Files } from "./files";

export function writeDefinitions(out: string): void {
  for (const [path, file] of unpack(readFileSync(PACK))) {
    const to = join(out, DEFINITION_FILES, `${path}.gz`);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, zip(file));
  }
}

let files: Files | null = null;
export function serveDefinitions(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): void {
  const url = (request.url ?? "").split("?")[0]!;
  if (!url.startsWith("/definitions/")) return next();
  files ??= unpack(readFileSync(PACK));
  const file = url.startsWith(`${DEFINITION_FILES}/`)
    ? files.get(url.slice(DEFINITION_FILES.length + 1))
    : undefined;
  if (file === undefined) {
    response.statusCode = 404;
    response.end();
    return;
  }
  response.setHeader(
    "content-type",
    url.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8",
  );
  response.end(file);
}

export function definitions(): Plugin {
  return {
    name: "crossy-definitions",
    configureServer(server) {
      server.middlewares.use(serveDefinitions);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveDefinitions);
    },
    writeBundle({ dir }) {
      if (dir !== undefined) writeDefinitions(dir);
    },
  };
}
