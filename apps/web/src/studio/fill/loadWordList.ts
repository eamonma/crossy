import { decodeWordList, type Lexicon } from "@crossy/fill";

/**
 * Fetch a word list and index it. The file is gzipped by us, not by the server, so its size on the
 * wire is the same whoever serves it. `heard` is told how much has come, 0 to 1.
 */
export async function loadWordList(
  url: string,
  heard: (share: number) => void = () => {},
): Promise<Lexicon> {
  // A static file with no account in it, so it does not go through authedFetch.
  const res = await globalThis.fetch(url);
  // A single-page app answers a missing file with its page, so the type is checked as well.
  if (
    !res.ok ||
    !res.body ||
    res.headers.get("content-type")?.startsWith("text/html")
  )
    throw new Error(`The word list did not load (${res.status}).`);
  const plain = await new Response(
    res.body
      .pipeThrough(counted(Number(res.headers.get("content-length")), heard))
      .pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  return decodeWordList(new Uint8Array(plain)).lexicon;
}

/** The same bytes, telling how many of the whole have gone by. A server may not say the whole. */
function counted(
  whole: number,
  heard: (share: number) => void,
): ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>> {
  let come = 0;
  return new TransformStream({
    transform(bytes, on) {
      come += bytes.byteLength;
      if (whole > 0) heard(Math.min(1, come / whole));
      on.enqueue(bytes);
    },
  });
}
