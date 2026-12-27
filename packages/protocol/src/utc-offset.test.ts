// Runs vectors/handshake/utc-offset.json (PROTOCOL.md section 2) through the codec the session decodes a
// `hello` with. Each `then` is exact: a key absent from it must be absent from the result.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodeClientMessage } from "./codec";

const path = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../vectors/handshake/utc-offset.json",
);
const cases = JSON.parse(readFileSync(path, "utf8")) as readonly {
  readonly name: string;
  readonly frame: unknown;
  readonly then: { readonly hello: unknown };
}[];

describe("vectors/handshake/utc-offset.json", () => {
  it("has cases", () => expect(cases.length).toBeGreaterThan(10));

  it.each(cases)("$name", ({ frame, then }) => {
    expect(decodeClientMessage(frame)).toStrictEqual({
      ok: true,
      value: then.hello,
    });
  });
});
