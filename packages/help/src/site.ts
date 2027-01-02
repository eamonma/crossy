// What the help's site draws for somebody, by the features they have: the groups and their articles, the
// crossword on the first page, and each article with every name as the screen has it. Whatever they may not
// see is not in it at all, and nothing in it says that there is more.
import { webText } from "@crossy/copy/typography";
import type { Feature } from "@crossy/protocol";
import type { Article, Board, Device, Part, Words } from "./article";
import { crosswordOf } from "./crossword";
import type { Crossword } from "./crossword";
import type { Help } from "./help";
import { nameOn } from "./names";
import { flagsOf } from "./passages";

export type SiteInline =
  | { readonly kind: "text" | "name"; readonly text: string }
  /** Any one of the chords does it, each as its keys with + between. */
  | { readonly kind: "keys"; readonly chords: readonly string[] }
  | { readonly kind: "link"; readonly text: string; readonly to: string };
export type SiteWords = readonly SiteInline[];

export type SiteBlock =
  | { readonly kind: "text"; readonly words: SiteWords }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly items: readonly SiteWords[];
    }
  | { readonly kind: "board"; readonly board: Board };

export interface SitePart {
  readonly id: string | null;
  readonly title: string | null;
  readonly devices: readonly Device[] | null;
  readonly blocks: readonly SiteBlock[];
}

export interface SiteArticle {
  readonly slug: string;
  readonly title: string;
  readonly answers: readonly {
    readonly devices: readonly Device[];
    readonly words: SiteWords;
  }[];
  readonly parts: readonly SitePart[];
}

export interface Site {
  readonly groups: readonly {
    readonly title: string;
    readonly articles: readonly Pick<SiteArticle, "slug" | "title">[];
  }[];
  readonly crossword: Crossword;
  readonly articles: Readonly<Record<string, SiteArticle>>;
}

/** Null while the help is closed. */
export const siteFor = (
  help: Help,
  features: readonly Feature[],
): Site | null => (help.open ? drawnFor(help, features) : null);

/** The site as it would be if the help were open: for the checks, and for a look at it before that. */
export function drawnFor(help: Help, features: readonly Feature[]): Site {
  const seen = (...gated: readonly { readonly flag: Feature | null }[]) =>
    flagsOf(...gated).every((flag) => features.includes(flag));
  const groups = help.groups.filter((group) => seen(group));
  const articles = help.articles.filter((article) => seen(article));
  const crossword = crosswordOf(
    articles.map(({ slug, entry, group }) => ({
      slug,
      letters: entry,
      group,
      leads: groups.some((one) => one.id === group && one.lead === slug),
    })),
  );
  const inOrder = crossword.entries.map(({ slug }) =>
    articles.find((one) => one.slug === slug)!,
  );
  return {
    groups: groups
      .map(({ id, title }) => ({
        title: webText(title),
        articles: inOrder
          .filter((one) => one.group === id)
          .map((one) => ({ slug: one.slug, title: webText(one.title) })),
      }))
      .filter((group) => group.articles.length > 0),
    crossword,
    articles: Object.fromEntries(
      articles.map((article) => [
        article.slug,
        drawn(
          article,
          article.parts.filter((part) => seen(part)),
          help,
        ),
      ]),
    ),
  };
}

function drawn(
  article: Article,
  parts: readonly Part[],
  help: Help,
): SiteArticle {
  const { slug, title, answers, platforms } = article;
  return {
    slug,
    title: webText(title),
    answers: answers.map(({ devices, words }) => ({
      devices,
      words: said(words, devices, help),
    })),
    parts: parts.map((part) => {
      const on = part.platforms ?? platforms;
      return {
        id: part.id,
        title: part.title === null ? null : webText(part.title),
        devices: part.platforms,
        blocks: part.blocks.map((block): SiteBlock => {
          switch (block.kind) {
            case "text":
              return { kind: "text", words: said(block.words, on, help) };
            case "list":
              return {
                kind: "list",
                ordered: block.ordered,
                items: block.items.map((item) => said(item, on, help)),
              };
            case "board": {
              const { says, done } = block.board;
              return {
                kind: "board",
                board: {
                  ...block.board,
                  says: webText(says),
                  done: done === null ? null : webText(done),
                },
              };
            }
          }
        }),
      };
    }),
  };
}

/** The words with each name as these devices show it. They all show the same one (checks/names.ts). */
const said = (
  words: Words,
  devices: readonly Device[],
  help: Help,
): SiteWords =>
  words.map((word): SiteInline => {
    switch (word.kind) {
      case "text":
        return { kind: "text", text: webText(word.text) };
      case "link":
        return { kind: "link", text: webText(word.text), to: word.to };
      case "name":
        return {
          kind: "name",
          text: webText(
            nameOn(help.names.get(word.key)!, devices[0]!, word.args),
          ),
        };
      case "keys":
        return {
          kind: "keys",
          chords: help.shortcuts[word.shortcut]!.split(" | "),
        };
    }
  });

const HOME = "/help";

/** Every address the site has: what a sitemap lists, for the site somebody signed out is given. */
export const addressesOf = (site: Site | null): readonly string[] =>
  site === null
    ? []
    : [HOME, ...Object.keys(site.articles).map((slug) => `${HOME}/${slug}`)];

/** What stands at an address. Null is the page for an address that does not exist, and it is the same null
 * for an article that somebody may not see. */
export function pageAt(
  site: Site | null,
  address: string,
): "contents" | SiteArticle | null {
  if (site === null) return null;
  if (address === HOME) return "contents";
  const slug = address.startsWith(`${HOME}/`)
    ? address.slice(HOME.length + 1)
    : "";
  return Object.hasOwn(site.articles, slug) ? site.articles[slug]! : null;
}
