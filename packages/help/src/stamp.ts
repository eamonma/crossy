// What an article was held to when somebody last read it (help/read.json). Each name, shortcut and vector
// file is an item of its own, with its words where it has some, so a change can be shown and not only told.
import type { Message } from "@crossy/copy/catalog";
import { parseMessage, referencedArgs } from "@crossy/copy/message";
import { DEVICES } from "./article";
import type { Article, Device } from "./article";
import type { Help, Stamp } from "./help";
import { saying } from "./names";
import { passagesOf } from "./passages";

export interface Change {
  readonly item: string;
  /** Null for what the article did not rest on before, or does not any more. */
  readonly was: string | null;
  readonly now: string | null;
}

export const nameItem = (key: string): string => `copy ${key}`;
export const shortcutItem = (id: string): string => `shortcut ${id}`;
export const vectorItem = (path: string): string => `vectors ${path}`;

export function stampOf(article: Article, help: Help): Stamp {
  const quoted = passagesOf(article).flatMap((passage) => passage.words);
  const keys = [
    ...article.watches.keys,
    ...quoted.flatMap((word) => (word.kind === "name" ? [word.key] : [])),
  ];
  const shortcuts = quoted.flatMap((word) =>
    word.kind === "keys" ? [word.shortcut] : [],
  );
  const files = [...help.vectors].filter(([path]) =>
    article.watches.vectors.some((watched) => holds(watched, path)),
  );
  const items = [
    ...keys.map((key) => [nameItem(key), saidBy(help.names.get(key))]),
    ...shortcuts.map((id) => [shortcutItem(id), help.shortcuts[id] ?? ""]),
    ...files.map(([path, says]) => [vectorItem(path), says]),
  ] as [string, string][];
  return Object.fromEntries(items.sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Whether a watched path is this file, or a folder it is in. */
export const holds = (watched: string, path: string): boolean =>
  path === watched || path.startsWith(`${watched}/`);

/** The text of a message in the catalogue's own form, with each device's where it has another. */
function saidBy(message: Message | undefined): string {
  if (message === undefined) return "";
  const others = DEVICES.flatMap((device) => {
    const own = message.overrides[device];
    return own === undefined ? [] : [`${device}: ${own.text}`];
  });
  return others.length === 0
    ? message.text
    : `${message.text} (${others.join("; ")})`;
}

const DEVICE = `(?:${DEVICES.join("|")}): `;
const WITH_DEVICES = new RegExp(`^(.*?)(?: \\((${DEVICE}.*)\\))?$`, "s");
const NEXT_DEVICE = new RegExp(`; (?=${DEVICE})`);

/** What a stamped message said on a device with these arguments. Where it took others, its text as stamped. */
export function saidThen(
  stamped: string,
  device: Device,
  args: Readonly<Record<string, string>>,
): string {
  const [, all = stamped, others = ""] = WITH_DEVICES.exec(stamped) ?? [];
  const own = others
    .split(NEXT_DEVICE)
    .find((one) => one.startsWith(`${device}: `));
  const text = own?.slice(`${device}: `.length) ?? all;
  const parts = parseMessage(text);
  return [...referencedArgs(parts)].every((one) => one in args)
    ? saying(parts, args)
    : text;
}

export function changesSince(
  stamp: Stamp | undefined,
  now: Stamp,
): readonly Change[] {
  const before = stamp ?? {};
  return [...new Set([...Object.keys(before), ...Object.keys(now)])]
    .sort()
    .map((item) => ({
      item,
      was: before[item] ?? null,
      now: now[item] ?? null,
    }))
    .filter((change) => change.was !== change.now);
}
