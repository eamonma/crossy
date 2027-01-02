// The whole help in hand: every article, what stands round them, and what of the product they are held to.
// load.ts reads it from the repo, and a test makes a small one from text.
import type { Catalog, Surface } from "@crossy/copy/catalog";
import { FEATURES } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";
import { parse } from "yaml";
import type { Article, Problem } from "./article";
import type { Names } from "./names";
import { namesIn } from "./names";
import { parseArticle } from "./parse";

export const CONTENTS = "help/contents.yaml";
export const COVERAGE = "help/coverage.yaml";
export const READ = "help/read.json";

export interface Group {
  readonly id: string;
  readonly title: string;
  /** The article that stands first. The others follow the crossword's numbers. */
  readonly lead: string;
  readonly flag: Feature | null;
}

/** What the help says of one surface of the catalogue. */
export type Covered =
  { readonly articles: readonly string[] } | { readonly none: string };

/** What an article was held to when somebody last read it: each thing, and how it was then. */
export type Stamp = Readonly<Record<string, string>>;

export interface Help {
  /** Whether /help is there at all. */
  readonly open: boolean;
  readonly groups: readonly Group[];
  readonly articles: readonly Article[];
  /** Articles that are to be written, by name, with their titles. */
  readonly planned: Readonly<Record<string, string>>;
  readonly coverage: Readonly<Record<string, Covered>>;
  readonly stamps: Readonly<Record<string, Stamp>>;
  readonly surfaces: readonly Surface[];
  readonly names: Names;
  /** The website's shortcuts by id, each with its keys as one line. */
  readonly shortcuts: Readonly<Record<string, string>>;
  /** Every file in vectors/, by its path there, with what it says of behaviour (vectors.ts). */
  readonly vectors: ReadonlyMap<string, string>;
}

export interface Files {
  /** Each article's text, by its name. */
  readonly articles: Readonly<Record<string, string>>;
  readonly contents: string;
  readonly coverage: string;
  readonly read: string;
  readonly shortcuts: string;
  readonly catalog: Catalog;
  readonly vectors: ReadonlyMap<string, string>;
}

/** The help, and what in its files could not be read. An article with a problem is left out. */
export function helpOf(files: Files): {
  help: Help;
  problems: readonly Problem[];
} {
  const problems: Problem[] = [];
  const articles = Object.entries(files.articles).flatMap(([slug, source]) => {
    const read = parseArticle(slug, source);
    problems.push(...read.problems);
    return read.article === null ? [] : [read.article];
  });
  const contents = parse(files.contents) as {
    open: unknown;
    groups: (Omit<Group, "flag"> & { flag?: string })[];
  };
  const groups = contents.groups.map(({ id, title, lead, flag }) => {
    const feature = FEATURES.find((one) => one === flag) ?? null;
    if (flag !== undefined && feature === null)
      problems.push({
        rule: "flag",
        where: CONTENTS,
        message: `The group ${id} has the flag ${flag}, and there is no such feature (packages/protocol/src/features.ts).`,
      });
    return { id, title, lead, flag: feature };
  });
  const coverage = parse(files.coverage) as {
    planned?: Record<string, string> | null;
    surfaces: Record<string, string[] | { none: string }>;
  };
  return {
    help: {
      open: contents.open === true,
      groups,
      articles,
      planned: coverage.planned ?? {},
      coverage: Object.fromEntries(
        Object.entries(coverage.surfaces).map(([surface, covered]) => [
          surface,
          Array.isArray(covered) ? { articles: covered } : covered,
        ]),
      ),
      stamps: JSON.parse(files.read) as Record<string, Stamp>,
      surfaces: files.catalog.surfaces,
      names: namesIn(files.catalog),
      shortcuts: JSON.parse(files.shortcuts) as Record<string, string>,
      vectors: files.vectors,
    },
    problems,
  };
}
