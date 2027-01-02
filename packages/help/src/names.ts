// A name on screen, from the catalogue itself (copy/*.yaml) and not from one platform's table of it, so that
// an article can quote what only a phone says.
import type { Catalog, Message } from "@crossy/copy/catalog";
import { shapeOf } from "@crossy/copy/message";
import type { Part } from "@crossy/copy/message";
import type { Device } from "./article";

export type Names = ReadonlyMap<string, Message>;

export const namesIn = (catalog: Catalog): Names =>
  new Map(
    catalog.surfaces.flatMap((surface) =>
      surface.messages.map((message) => [message.key, message] as const),
    ),
  );

export const surfaceOf = (key: string): string => key.split(".", 1)[0]!;

/** What a device shows for a message. Every argument is given (checks/names.ts). */
export function nameOn(
  message: Message,
  device: Device,
  args: Readonly<Record<string, string>>,
): string {
  return saying((message.overrides[device] ?? message).parts, args);
}

/** A message's words with its arguments filled in. */
export function saying(
  parts: readonly Part[],
  args: Readonly<Record<string, string>>,
): string {
  const shape = shapeOf(parts);
  if (shape.kind === "simple") return say(shape.parts, args, "");
  const value = args[shape.arg] ?? "";
  const branch =
    shape.kind === "select"
      ? value
      : new Intl.PluralRules("en").select(Number(value));
  return say(shape.branches[branch] ?? shape.branches["other"]!, args, value);
}

const say = (
  parts: readonly Part[],
  args: Readonly<Record<string, string>>,
  count: string,
): string =>
  parts
    .map((part) =>
      part.kind === "text"
        ? part.value
        : part.kind === "arg"
          ? (args[part.name] ?? "")
          : count,
    )
    .join("");
