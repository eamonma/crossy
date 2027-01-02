// Runs vectors/full-board/receive.json (PROTOCOL.md section 6, a full board that is wrong) through the
// codec, which is what the web and the TV decode.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeServerMessage } from "./codec";

interface ReceiveCase {
  readonly name: string;
  readonly frame: Readonly<Record<string, unknown>>;
  readonly then: { readonly fullButWrong: boolean };
}
const cases = JSON.parse(
  readFileSync(
    new URL("../../../vectors/full-board/receive.json", import.meta.url),
    "utf8",
  ),
) as ReceiveCase[];

describe("a full board that is wrong, as it is read (vectors/full-board/receive.json)", () => {
  it.each(cases)("$name", ({ frame, then }) => {
    const { fullButWrong, ...letter } = frame;
    void fullButWrong;
    expect(decodeServerMessage(frame)).toEqual({
      ok: true,
      value: {
        ...letter,
        ...(then.fullButWrong && { fullButWrong: true }),
      },
    });
  });
});
