// Reads the help from the repo, with what it is held to: the catalogue, the vectors and the website's
// shortcuts. The only module here that opens files, beside the command line.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "@crossy/copy/catalog";
import type { Problem } from "./article";
import { CONTENTS, COVERAGE, READ, helpOf } from "./help";
import type { Help } from "./help";
import { behaviourOf } from "./vectors";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

/** An article's file. WRITING.md is for its writer, and is none. */
const ARTICLE = /^([a-z]+(?:-[a-z]+)*)\.md$/;

export function loadHelp(root = REPO_ROOT): {
  help: Help;
  problems: readonly Problem[];
} {
  const text = (path: string) => readFileSync(join(root, path), "utf8");
  return helpOf({
    articles: articlesIn(join(root, "help")),
    contents: text(CONTENTS),
    coverage: text(COVERAGE),
    read: text(READ),
    shortcuts: text("help/shortcuts.json"),
    catalog: loadCatalog(root).catalog,
    vectors: new Map(
      readdirSync(join(root, "vectors"), { recursive: true })
        .map(String)
        .filter((path) => path.endsWith(".json"))
        .sort()
        .map((path) => [
          path,
          behaviourOf(JSON.parse(text(join("vectors", path)))),
        ]),
    ),
  });
}

function articlesIn(folder: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(folder)
      .sort()
      .flatMap((file) => {
        const slug = ARTICLE.exec(file)?.[1];
        return slug === undefined
          ? []
          : [[slug, readFileSync(join(folder, file), "utf8")]];
      }),
  );
}
