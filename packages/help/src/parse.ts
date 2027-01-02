// A file in help/ read into an Article. What cannot be read is a Problem with its line, and nothing is
// guessed: a file with a problem gives no article.
import { FEATURES } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";
import { parse } from "yaml";
import { DEVICES, fileOf } from "./article";
import type {
  Answer,
  Article,
  Block,
  Device,
  Part,
  Problem,
  Words,
} from "./article";
import { parseBoard } from "./board";
import { wordsOf } from "./words";

const FILE = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
const HEAD_FIELDS = [
  "title",
  "group",
  "entry",
  "platforms",
  "flag",
  "standIn",
  "watches",
  "why",
  "reader",
  "answer",
];
const ENTRY = /^[A-Z]{3,12}$/;
const ITEM = /^(-|\d+\.) /;
/** A field of a part: one word, a colon and a value, straight under the heading. */
const PART_FIELD = /^([a-zA-Z]+): (.+)$/;

interface Parsed {
  readonly article: Article | null;
  readonly problems: readonly Problem[];
}

export function parseArticle(slug: string, source: string): Parsed {
  const problems: Problem[] = [];
  const report: Report = (rule, line, message) =>
    void problems.push({ rule, where: `${fileOf(slug)}:${line}`, message });

  const [, head, body] = FILE.exec(source) ?? [];
  if (head === undefined || body === undefined) {
    report(
      "head",
      1,
      "An article begins with a head between two lines of ---.",
    );
    return { article: null, problems };
  }
  const read = readHead(head, report);
  if (read === null) return { article: null, problems };
  const bodyLine = head.split("\n").length + 3;
  const parts = readParts(body, bodyLine, read.platforms, report);
  return {
    article: problems.length === 0 ? { slug, ...read, parts } : null,
    problems,
  };
}

type Report = (rule: string, line: number, message: string) => void;

type Head = Omit<Article, "slug" | "parts">;

function readHead(source: string, report: Report): Head | null {
  // Every problem of the head is at its first line: there are few lines, and the message names the field.
  const at = (rule: string, message: string) => report(rule, 1, message);
  let fields: Record<string, unknown>;
  try {
    fields = (parse(source) ?? {}) as Record<string, unknown>;
  } catch (error) {
    at("head", String(error));
    return null;
  }
  const unknown = Object.keys(fields).filter((f) => !HEAD_FIELDS.includes(f));
  if (unknown.length > 0) at("head", `No such field: ${unknown.join(", ")}.`);

  const text = (field: string): string => {
    const value = fields[field];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    at("head", `${field} is missing.`);
    return "";
  };
  const title = text("title");
  const group = text("group");
  const why = text("why");
  const entry = text("entry");
  if (entry !== "" && !ENTRY.test(entry))
    at("head", "entry is one word of 3 to 12 capitals, for the crossword.");

  const platforms = devicesOf(list(fields["platforms"]));
  if (platforms === null)
    at("platform", `platforms is a list of ${DEVICES.join(", ")}.`);
  const flag = flagOf(fields["flag"]);
  if (flag === undefined) at("flag", noSuchFeature(fields["flag"]));
  const watches = (fields["watches"] ?? {}) as Record<string, unknown>;

  return {
    title,
    group,
    entry,
    platforms: platforms ?? [],
    flag: flag ?? null,
    standIn: fields["standIn"] === true,
    watches: { vectors: list(watches["vectors"]), keys: list(watches["keys"]) },
    why,
    reader: typeof fields["reader"] === "string" ? fields["reader"] : null,
    answers: readAnswers(fields["answer"], platforms ?? [], at),
  };
}

function readAnswers(
  source: unknown,
  platforms: readonly Device[],
  at: (rule: string, message: string) => void,
): readonly Answer[] {
  const given: readonly (readonly [readonly Device[] | null, unknown])[] =
    typeof source === "object" && source !== null
      ? Object.entries(source).map(([key, text]) => [
          devicesOf(key.split(", ")),
          text,
        ])
      : [[platforms, source]];
  const answers = given.flatMap(([devices, text]): Answer[] => {
    if (devices === null || typeof text !== "string") return [];
    const { words, foreign } = wordsOf(text.trim());
    if (words === null) at("markup", notInTheFormat(foreign));
    return words === null ? [] : [{ devices, words }];
  });
  const answered = answers.flatMap((answer) => answer.devices);
  const once =
    answered.length === platforms.length &&
    platforms.every((device) => answered.includes(device));
  if (!once)
    at(
      "answer",
      "answer is the first line of the article: one text, or one for each device, as web: … and ios, android: …. Each of the article's platforms has one.",
    );
  return answers;
}

function readParts(
  body: string,
  firstLine: number,
  platforms: readonly Device[],
  report: Report,
): readonly Part[] {
  const parts: Part[] = [];
  let line = firstLine;
  for (const source of body.split(/^(?=## )/m)) {
    const part = readPart(source, line, platforms, report);
    line += source.split("\n").length - 1;
    if (part === null) continue;
    if (parts.some((one) => one.id === part.id))
      report("part", part.line, `Two parts are called ${part.title}.`);
    parts.push(part);
  }
  return parts;
}

function readPart(
  source: string,
  firstLine: number,
  platforms: readonly Device[],
  report: Report,
): Part | null {
  const sections = sectionsOf(source, firstLine);
  const [first] = sections;
  if (first === undefined) return null;
  const blocksOf = (from: readonly Section[]): readonly Block[] =>
    from.flatMap((section) => readBlock(section, report) ?? []);
  if (!first.lines[0]!.startsWith("## "))
    return {
      id: null,
      title: null,
      line: first.line,
      flag: null,
      platforms: null,
      blocks: blocksOf(sections),
    };

  const title = first.lines.shift()!.slice(3).trim();
  // The fields stand under the heading, with an empty line between when Prettier has been there.
  const under = first.lines.length > 0 ? sections : sections.slice(1);
  const fields = under[0]?.lines.every((line) => PART_FIELD.test(line))
    ? under[0]
    : null;
  return {
    id: addressOf(title),
    title,
    line: first.line,
    ...readPartFields(fields, platforms, report),
    blocks: blocksOf(fields === null ? under : under.slice(1)),
  };
}

function readPartFields(
  fields: Section | null,
  platforms: readonly Device[],
  report: Report,
): Pick<Part, "flag" | "platforms"> {
  let flag: Feature | null = null;
  let own: readonly Device[] | null = null;
  for (const text of fields?.lines ?? []) {
    const { line } = fields!;
    const [, name, value] = PART_FIELD.exec(text)!;
    switch (name) {
      case "flag":
        flag = flagOf(value) ?? null;
        if (flag === null) report("flag", line, noSuchFeature(value));
        break;
      case "platform":
        own = devicesOf(value!.split(", "));
        if (own === null || own.some((one) => !platforms.includes(one)))
          report(
            "platform",
            line,
            "platform is one or more of the article's platforms, as ios, android.",
          );
        break;
      default:
        report("part", line, `A part has flag and platform, and no ${name}.`);
    }
  }
  return { flag, platforms: own };
}

interface Section {
  readonly line: number;
  readonly lines: string[];
}

/** Runs of lines with nothing empty between them. A board keeps its empty lines. */
function sectionsOf(source: string, firstLine: number): Section[] {
  const sections: Section[] = [];
  let open = false;
  let fenced = false;
  source.split("\n").forEach((line, i) => {
    if (line.trim() === "" && !fenced) {
      open = false;
      return;
    }
    if (line.startsWith("```")) fenced = !fenced;
    if (open) sections.at(-1)!.lines.push(line);
    else sections.push({ line: firstLine + i, lines: [line] });
    open = true;
  });
  return sections;
}

function readBlock({ line, lines }: Section, report: Report): Block | null {
  if (lines[0] === "```board") {
    const { board, refused } = parseBoard(lines.slice(1, -1).join("\n"));
    if (refused === null) return { kind: "board", line, board };
    report(
      "board",
      line,
      `${refused} A board's fields are in packages/help/README.md.`,
    );
    return null;
  }
  const read = (text: string): Words => {
    const { words, foreign } = wordsOf(text);
    if (foreign !== null) report("markup", line, notInTheFormat(foreign));
    return words ?? [];
  };
  const first = ITEM.exec(lines[0]!);
  if (first === null)
    return {
      kind: "text",
      line,
      words: read(lines.map((one) => one.trim()).join(" ")),
    };
  const items: string[] = [];
  for (const one of lines)
    if (ITEM.test(one)) items.push(one.replace(ITEM, ""));
    else items[items.length - 1] += ` ${one.trim()}`;
  return {
    kind: "list",
    line,
    ordered: first[1] !== "-",
    items: items.map(read),
  };
}

const notInTheFormat = (foreign: string): string =>
  `Not in the help's format: ${foreign}. An article has paragraphs, lists, links, names, shortcuts and boards (packages/help/README.md).`;

const noSuchFeature = (flag: unknown): string =>
  `There is no feature ${String(flag)}. The features are ${FEATURES.join(", ")} (packages/protocol/src/features.ts).`;

/** Null for no flag, and undefined for one that is no feature. */
function flagOf(value: unknown): Feature | null | undefined {
  return value === undefined ? null : FEATURES.find((one) => one === value);
}

function devicesOf(names: readonly string[]): readonly Device[] | null {
  const devices = DEVICES.filter((device) => names.includes(device));
  return devices.length === names.length && names.length > 0 ? devices : null;
}

const list = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.map(String) : [];

/** ASCII only, as every address is (INV-1). */
const addressOf = (title: string): string =>
  title
    .replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
