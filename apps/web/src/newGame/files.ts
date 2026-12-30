// A puzzle file on its way to the server. The kind of file is all that is read here, from how it begins:
// the answers are in it, and the server alone reads those (INV-6). A file's name decides only what a file
// nothing is recognised in is told.
import { Copy } from "@crossy/copy/web";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { LeftOut } from "@crossy/protocol";
import { joinList } from "../ui/listJoin";

/** What the picker offers. */
export const PICKED = ".puz,.ipuz,.json,application/json";

/** The body for `POST /puzzles`, or why there is none. */
export type Packed = { readonly body: string } | { readonly why: string };

const PUZ_MAGIC = "ACROSS&DOWN\u0000";
/** How much of a file is looked through for what kind it is. */
const HEAD = 4_096;
const IPUZ_VERSION = /"version"\s*:\s*"https?:\\?\/\\?\/(?:www\.)?ipuz\.org/;

/** The end of a file's name, `.puz`, in small letters, or "" where it has none. */
const endOf = (name: string): string =>
  /\.[A-Za-z0-9]{1,12}$/.exec(name)?.[0].toLowerCase() ?? "";

const latin1 = (bytes: Uint8Array): string => {
  let text = "";
  // In pieces, since a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += HEAD)
    text += String.fromCharCode(...bytes.subarray(at, at + HEAD));
  return text;
};
const enveloped = (format: string, document: string): string =>
  JSON.stringify({ format, document });

/** The text of a puzzle, pasted or in a file: an ipuz file says that it is one, and anything else is sent as
 * it is. */
export const bodyOfText = (text: string): string =>
  IPUZ_VERSION.test(text) ? enveloped("ipuz", text) : text;

export async function packFile(file: File): Promise<Packed> {
  if (file.size > PUZZLE_FILE_MAX_BYTES)
    return { why: Copy.create.file.tooBig };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { why: Copy.create.error.fileRead };
  }
  const end = endOf(file.name);
  if (end === ".puz" || latin1(bytes.subarray(0, HEAD)).includes(PUZ_MAGIC))
    return { body: enveloped("puz", btoa(latin1(bytes))) };
  const text = new TextDecoder().decode(bytes);
  if (end === ".ipuz") return { body: enveloped("ipuz", text) };
  if (/^\s*[{[]/.test(text) || IPUZ_VERSION.test(text))
    return { body: bodyOfText(text) };
  return {
    why:
      end === "" || end === ".json"
        ? Copy.create.file.notAPuzzle
        : Copy.create.file.otherFormat({ kind: end }),
  };
}

/** What the server said of a file it took: the things that did not come along, or null. */
export function withoutSentence(leftOut: unknown): string | null {
  if (!Array.isArray(leftOut) || leftOut.length === 0) return null;
  const phrases = Copy.create.left;
  const named = leftOut.map((one) =>
    typeof one === "string" && Object.hasOwn(phrases, one)
      ? phrases[one as LeftOut]
      : phrases.other,
  );
  return Copy.create.add.without({ things: joinList([...new Set(named)]) });
}
