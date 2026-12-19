// Runs vectors/reactions/count.json (PROTOCOL.md section 9, the finish spam): its send cases
// against `reactionRelay`, the count gate the session runs on every valid `react`, and its
// receive cases through the codec and `reactionCount`, what every device reads. Each `then` is
// exact (vectors/reactions/README.md): a key absent from the expected notice must be absent.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodeClientMessage, decodeServerMessage } from "./codec";
import type { ReactMessage, ReactionNotice } from "./messages";
import { REACT_COUNT_MAX, reactionCount, reactionRelay } from "./reactions";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/reactions/count.json");

type CountCase =
  | {
      readonly name: string;
      readonly kind: "send";
      readonly given: { readonly userId: string; readonly react: unknown };
      readonly then:
        | {
            readonly relayed: true;
            readonly notice: ReactionNotice;
            readonly recordedCount: number;
          }
        | { readonly relayed: false };
    }
  | {
      readonly name: string;
      readonly kind: "receive";
      readonly given: { readonly notice: unknown };
      readonly then: { readonly count: number };
    };

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as CountCase[];

describe("vectors/reactions/count.json", () => {
  it("holds send and receive cases, each named once", () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    expect(cases.some((c) => c.kind === "send")).toBe(true);
    expect(cases.some((c) => c.kind === "receive")).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      if (c.kind === "send") {
        // The frame decodes: every count in the file is an integer, the codec's shape.
        const decoded = decodeClientMessage(c.given.react);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok || decoded.value.type !== "react") return;
        const relay = reactionRelay(c.given.userId, decoded.value);
        if (!c.then.relayed) {
          expect(relay).toBeNull();
          return;
        }
        expect(relay).not.toBeNull();
        expect(relay!.notice).toStrictEqual(c.then.notice);
        expect(relay!.count).toBe(c.then.recordedCount);
      } else {
        const decoded = decodeServerMessage(c.given.notice);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok || decoded.value.type !== "reaction") return;
        expect(reactionCount(decoded.value)).toBe(c.then.count);
      }
    });
  }
});

describe("reactionRelay beyond the vectors", () => {
  const react = (count?: number): ReactMessage =>
    count === undefined
      ? { type: "react", emoji: "🔥", cell: 3 }
      : { type: "react", emoji: "🔥", cell: 3, count };

  it("pins the bound at 20 (PROTOCOL.md section 9)", () => {
    expect(REACT_COUNT_MAX).toBe(20);
  });

  it("passes every count from 1 to 20 and nothing either side", () => {
    for (let n = -1; n <= 22; n++) {
      const relayed = reactionRelay("u1", react(n)) !== null;
      expect(relayed, String(n)).toBe(n >= 1 && n <= 20);
    }
  });

  it("drops a count that is not an integer, should one reach it undecoded", () => {
    expect(reactionRelay("u1", react(2.5))).toBeNull();
    expect(reactionRelay("u1", react(Number.NaN))).toBeNull();
  });

  it("carries the emoji grapheme and cell through untouched (receive-any, section 9)", () => {
    const relay = reactionRelay("u9", {
      type: "react",
      emoji: "🦀",
      cell: 40,
      count: 3,
    });
    expect(relay?.notice).toStrictEqual({
      type: "reaction",
      userId: "u9",
      emoji: "🦀",
      cell: 40,
      count: 3,
    });
  });
});
