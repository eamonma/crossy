// An article as the passages somebody reads, each with who it is for: the features they must have and the
// devices it speaks of. Every check walks these, so none can forget a heading, a board or the answer.
import type { Feature } from "@crossy/protocol";
import type { Article, Block, Device, Part, Words } from "./article";
import { fileOf } from "./article";

export interface Passage {
  readonly where: string;
  /** Somebody needs every one of these to be given the passage. */
  readonly flags: readonly Feature[];
  readonly devices: readonly Device[];
  readonly words: Words;
}

const plain = (text: string): Words => [{ kind: "text", text }];

export const flagsOf = (
  ...gated: readonly { readonly flag: Feature | null }[]
): readonly Feature[] =>
  gated.flatMap(({ flag }) => (flag === null ? [] : [flag]));

export function passagesOf(article: Article): readonly Passage[] {
  const file = fileOf(article.slug);
  const head = { where: `${file}:1`, flags: flagsOf(article) };
  return [
    { ...head, devices: article.platforms, words: plain(article.title) },
    ...article.answers.map(({ devices, words }) => ({
      ...head,
      devices,
      words,
    })),
    ...article.parts.flatMap((part) => passagesOfPart(article, part, file)),
  ];
}

function passagesOfPart(
  article: Article,
  part: Part,
  file: string,
): readonly Passage[] {
  const scope = {
    flags: flagsOf(article, part),
    devices: part.platforms ?? article.platforms,
  };
  const heading =
    part.title === null
      ? []
      : [{ ...scope, where: `${file}:${part.line}`, words: plain(part.title) }];
  return [
    ...heading,
    ...part.blocks.flatMap((block) =>
      wordsIn(block).map((words) => ({
        ...scope,
        where: `${file}:${block.line}`,
        words,
      })),
    ),
  ];
}

function wordsIn(block: Block): readonly Words[] {
  switch (block.kind) {
    case "text":
      return [block.words];
    case "list":
      return block.items;
    case "board": {
      const { says, done, friends } = block.board;
      const texts = [says, ...(done === null ? [] : [done])];
      return [...texts, ...Object.keys(friends)].map(plain);
    }
  }
}
