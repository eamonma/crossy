// The pictures of a puzzle, read in the person's own session and sent beside its document (PROTOCOL.md
// section 12, "A picture on the board"; D21). The popup and the worker read them, never a content script:
// a publisher keeps pictures on other hosts, and only an extension page that was let onto a host may read
// from one that does not say that anybody may.
//
// A picture is never a reason not to add a puzzle. One that cannot be read is left out, and the server says
// what the puzzle came without.
import { PICTURE_MAX_BYTES } from "@crossy/protocol";
import type { SentPicture } from "@crossy/protocol";
import { warnDiagnostic } from "./diagnostic";
import type { Envelope, NamedPicture } from "./envelope";
import { overlaysOf } from "./nyt/pictures";

/** The pictures a document names, on secure addresses alone. */
export function namedPictures({
  format,
  document,
}: Pick<Envelope, "format" | "document">): readonly NamedPicture[] {
  const named = format === "nyt" ? overlaysOf(document) : [];
  return named.filter(
    ({ url }) => URL.canParse(url) && new URL(url).protocol === "https:",
  );
}

/** Longer than a picture takes, and short enough to wait for with a button pressed. */
const TIMEOUT_MS = 10_000;

function base64(bytes: Uint8Array): string {
  let text = "";
  // In parts: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

async function readPicture(
  { place, url }: NamedPicture,
  read: typeof fetch,
): Promise<SentPicture | null> {
  try {
    const answer = await read(url, {
      credentials: "include",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok) throw new Error(`status ${answer.status}`);
    const picture = await answer.blob();
    if (picture.size > PICTURE_MAX_BYTES) throw new Error("size");
    return {
      place,
      data: base64(new Uint8Array(await picture.arrayBuffer())),
    };
  } catch (why) {
    warnDiagnostic("picture", { place, reason: String(why) });
    return null;
  }
}

/** The envelope with the pictures that could be read. One that names none is as it was. */
export async function withPictures(
  envelope: Envelope,
  read: typeof fetch = (...asked) => fetch(...asked),
): Promise<Envelope> {
  const sent = await Promise.all(
    namedPictures(envelope).map((named) => readPicture(named, read)),
  );
  const pictures = sent.filter((one) => one !== null);
  return pictures.length === 0 ? envelope : { ...envelope, pictures };
}
