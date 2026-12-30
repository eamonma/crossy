// What a file is sent as (files.ts): the kind is read from how the file begins, and the server reads the
// rest (INV-6). The bytes of a .puz file arrive as they are.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { LEFT_OUT, PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import { bodyOfText, packFile, withoutSentence } from "./files";

const of = Copy.create.file;
const pack = (name: string, ...parts: BlobPart[]) =>
  packFile(new File(parts, name));
const sent = async (name: string, ...parts: BlobPart[]): Promise<unknown> => {
  const packed = await pack(name, ...parts);
  if ("why" in packed) throw new Error(packed.why);
  return JSON.parse(packed.body);
};
const MAGIC = "\u0001\u0002ACROSS&DOWN\u0000";

describe("a file's kind", () => {
  it("a .puz file is sent as base64 of its bytes, whatever they are and whatever it is called", async () => {
    const every = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);
    for (const name of [
      "saturday.puz",
      "SATURDAY.PUZ",
      "attachment",
      "a.txt",
    ]) {
      const { format, document } = (await sent(name, MAGIC, every)) as {
        format: string;
        document: string;
      };
      expect(format).toBe("puz");
      const bytes = Uint8Array.from(atob(document), (c) => c.charCodeAt(0));
      expect(bytes.slice(MAGIC.length)).toEqual(every);
    }
  });

  it("a file called .puz that is none is sent all the same, for the server to say so", async () => {
    expect(await sent("empty.puz", "")).toEqual({
      format: "puz",
      document: "",
    });
  });

  it("an ipuz file is sent as its text, by its name or by its version", async () => {
    const text = '{ "version" : "http://ipuz.org/v2", "title": "Café" }';
    for (const name of ["a.ipuz", "a.json", "a"])
      expect(await sent(name, text)).toEqual({
        format: "ipuz",
        document: text,
      });
    const call = 'ipuz({"version":"http:\\/\\/ipuz.org\\/v1"})';
    expect(await sent("a.txt", call)).toEqual({
      format: "ipuz",
      document: call,
    });
    expect(JSON.parse(bodyOfText(text))).toEqual({
      format: "ipuz",
      document: text,
    });
  });

  it("any other JSON is sent as it is", async () => {
    const text = ' {"size":{"rows":1,"cols":2}}';
    expect(await pack("monday.json", text)).toEqual({ body: text });
    expect(bodyOfText("not a puzzle")).toBe("not a puzzle");
  });

  it("anything else is refused here, by the kind its name says", async () => {
    for (const [name, why] of [
      ["scan.pdf", of.otherFormat({ kind: ".pdf" })],
      ["Barred.JPZ", of.otherFormat({ kind: ".jpz" })],
      ["monday.json", of.notAPuzzle],
      ["README", of.notAPuzzle],
    ] as const)
      expect(await pack(name, "<xml>")).toEqual({ why });
  });

  it("over a megabyte it is never read", async () => {
    const read = { name: "a.puz", size: PUZZLE_FILE_MAX_BYTES + 1 } as File;
    expect(await packFile(read)).toEqual({ why: of.tooBig });
  });
});

describe("what did not come along", () => {
  it("every name the server has is said in words of its own", () => {
    const all = LEFT_OUT.map((one) => withoutSentence([one]));
    expect(new Set(all).size).toBe(LEFT_OUT.length);
    expect(all.join()).not.toContain(Copy.create.left.other);
  });
  it("a name nobody knows is said once, as something", () => {
    expect(withoutSentence(["new", "newer", "constructor", 7])).toBe(
      Copy.create.add.without({ things: Copy.create.left.other }),
    );
  });
  it("nothing is nothing", () => {
    for (const none of [undefined, [], "shades"])
      expect(withoutSentence(none)).toBeNull();
  });
});
