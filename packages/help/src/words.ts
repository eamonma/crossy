// The words of a paragraph: plain text, names by their key, a shortcut's keys by its id, and links to other
// articles. Nothing else of Markdown is in the format, and finding some is refused, not passed over.
import type { Inline, Words } from "./article";

const NAME = /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+$/;
const SHORTCUT = /^keys:([a-zA-Z]+)$/;
const ARG = /^([a-zA-Z]+)=([^\s=]+)$/;
const TOKEN = /\{([^{}]*)\}|(!?)\[([^\]]*)\]\(([^)]*)\)/g;
const SLUG = /^[a-z]+(?:-[a-z]+)*$/;

/** What is left of Markdown or HTML in text that should have none, and how each is named to its writer. */
const FOREIGN: readonly (readonly [RegExp, string])[] = [
  [/\*\*|__/, "bold: a name is bold by itself, so quote it by its key"],
  [/`/, "code: write letters in capitals, and keys as {keys:…}"],
  [/<\/?[a-zA-Z]/, "HTML"],
  [/[{}]/, "a brace with no partner"],
  [/^#{1,6}\s/, "a heading of another size than ##"],
  [/^>\s/, "a quotation"],
  [/^\|/, "a table"],
];

/** The words, or what in them is not in the format. */
export function wordsOf(
  text: string,
): { words: Words; foreign: null } | { words: null; foreign: string } {
  const words: Inline[] = [];
  const refused = (foreign: string) => ({ words: null, foreign }) as const;
  let from = 0;
  const plain = (to: number): string | null => {
    const between = text.slice(from, to);
    if (between !== "") words.push({ kind: "text", text: between });
    return FOREIGN.find(([mark]) => mark.test(between))?.[1] ?? null;
  };
  for (const match of text.matchAll(TOKEN)) {
    const foreign = plain(match.index);
    if (foreign !== null) return refused(foreign);
    from = match.index + match[0].length;
    const [whole, braces, picture, label, to] = match;
    const inline =
      braces === undefined
        ? picture === "" && label !== "" && SLUG.test(to!)
          ? ({ kind: "link", text: label!, to: to! } as const)
          : null
        : quoted(braces);
    if (inline === null)
      return refused(
        braces === undefined
          ? `${whole}: a link is [words](the name of an article), and a picture is a board`
          : `${whole}: a name is {its.key}, with any arguments as {its.key name=value}, and a shortcut is {keys:its id}`,
      );
    words.push(inline);
  }
  const foreign = plain(text.length);
  return foreign === null ? { words, foreign } : refused(foreign);
}

function quoted(braces: string): Inline | null {
  const shortcut = SHORTCUT.exec(braces)?.[1];
  if (shortcut !== undefined) return { kind: "keys", shortcut };
  const [key = "", ...rest] = braces.split(/\s+/);
  const args = rest.map((one) => ARG.exec(one));
  if (!NAME.test(key) || args.includes(null)) return null;
  return {
    kind: "name",
    key,
    args: Object.fromEntries(args.map((arg) => [arg![1]!, arg![2]!])),
  };
}
