// A help small enough to read in a test: two articles, one of them the Studio's, over a catalogue of three
// surfaces. A test changes the one thing it is about.
import { parseCatalog } from "@crossy/copy/catalog";
import { helpOf } from "./help";
import type { Files, Help } from "./help";
import { stampOf } from "./stamp";

const copy = (surface: string, messages: string, header = "") => ({
  path: `copy/${surface}.yaml`,
  source: `surface: ${surface}\n${header}platforms: [web, ios, android]\nmessages:\n${messages}`,
});

export const SOLVE = `  solve.rebus:
    text: Rebus
    note: The key.
  solve.pencil:
    text: Pencil
    platforms: [ios, android]
    note: The key.
`;

export const catalogOf = (solve = SOLVE) =>
  parseCatalog([
    copy("solve", solve),
    copy(
      "studio",
      `  studio.start:
    text: Start with a word
    note: A heading.
`,
      "feature: studio\n",
    ),
    copy(
      "pill",
      `  pill.play:
    text: Play in Crossy
    note: A button.
`,
    ),
  ]).catalog;

const REBUS = `---
title: Put several letters in one square
group: playing
entry: REBUS
platforms: [web, ios, android]
watches:
  vectors: [v1/comparator]
why: Nobody presses a key whose name means nothing to them.
answer: Press {solve.rebus}, then type.
---

Press {keys:rebus} on a keyboard.

## In a puzzle you make

flag: studio

In the Studio too. See [the first puzzle](first).
`;
const FIRST = `---
title: Make your first puzzle
group: studio
entry: FIRST
platforms: [web]
flag: studio
why: No screen shows the whole way.
answer: Press {studio.start}.
---

Then [several letters](rebus).
`;

export const FILES: Files = {
  articles: { rebus: REBUS, first: FIRST },
  contents: `open: false
groups:
  - { id: playing, title: Playing, lead: rebus }
  - { id: studio, title: The Studio, lead: first, flag: studio }
`,
  coverage: `planned:
  pencil: Write a guess in pencil
surfaces:
  solve: [rebus, pencil]
  studio: [first]
  pill: { none: The button is its own words on somebody else's page. }
`,
  read: "{}",
  shortcuts: `{ "rebus": "Escape | Insert" }`,
  catalog: catalogOf(),
  vectors: new Map([
    ["v1/comparator/digits.json", "a1"],
    ["v1/comparator/turkish-i.json", "b2"],
  ]),
};

/** The small help with some of its files changed, every article read as it now stands. */
export function smallHelp(changed: Partial<Files> = {}): Help {
  const { help, problems } = helpOf({ ...FILES, ...changed });
  if (problems.length > 0) throw new Error(JSON.stringify(problems, null, 2));
  return {
    ...help,
    stamps: Object.fromEntries(
      help.articles.map((article) => [article.slug, stampOf(article, help)]),
    ),
  };
}

/** One article's text with something in it replaced. */
export function changedArticle(
  slug: "rebus" | "first",
  from: string,
  to: string,
): Partial<Files> {
  const source = FILES.articles[slug]!;
  if (!source.includes(from)) throw new Error(`${slug} does not say ${from}`);
  return {
    articles: { ...FILES.articles, [slug]: source.replace(from, to) },
  };
}
