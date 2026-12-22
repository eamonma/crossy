import { decodeWordList, type Lexicon } from "@crossy/fill";

/**
 * Fetch a word list and index it. The file is gzipped by us, not by the server, so its size on the
 * wire is the same whoever serves it.
 */
export async function loadWordList(url: string): Promise<Lexicon> {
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
    res.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  return decodeWordList(new Uint8Array(plain)).lexicon;
}
