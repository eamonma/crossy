// A pick's words on the web (design/post-game/ENDGAME.md section 6). The server chooses the
// sentences; this device looks each key up, formats the typed values and joins the result. These
// hold the lookup table to the contract (vectors/endgame/sentence-keys.json), every form the
// server can emit to a rendered paragraph (vectors/endgame/sentences.json), each value type to
// its format, and the rule that a pick is said whole or not at all: an unknown key, an unknown
// value type or a missing argument leaves it nothing to say (the play keeps it unsaid;
// sentences.unsaid.test.tsx).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import {
  SENTENCE_KEYS,
  clockDigits,
  renderPick,
  spanDigits,
} from "./sentences";
import type { WirePick, WireSentence } from "./wire";

const here = dirname(fileURLToPath(import.meta.url));
const vector = <T>(name: string): T =>
  JSON.parse(
    readFileSync(resolve(here, "../../../../vectors/endgame", name), "utf8"),
  ) as T;

const NAMES: Record<string, string> = {
  u1: "Ada",
  u2: "Bo",
  u3: "Cy Twombly",
};
const nameOf = (id: string): string | null => NAMES[id] ?? null;

function pick(
  sentences: WireSentence[],
  over: Partial<WirePick> = {},
): WirePick {
  return {
    slot: "opening",
    kind: "first-square",
    atSeconds: 4,
    playFromSeconds: 1.5,
    cells: [0],
    sentences,
    ...over,
  };
}

const across17 = { clue: { number: 17, direction: "across" } };

describe("the sentence table is the contract's keys", () => {
  const keys = vector<{
    prefix: string;
    keys: { key: string; args: Record<string, string> }[];
  }>("sentence-keys.json");

  it("knows every key of vectors/endgame/sentence-keys.json, with its argument names and types", () => {
    expect(keys.prefix).toBe("endgame.pick");
    for (const { key, args } of keys.keys)
      expect(SENTENCE_KEYS[key], key).toEqual(args);
  });

  it("knows no key the vector lacks", () => {
    expect(Object.keys(SENTENCE_KEYS).sort()).toEqual(
      keys.keys.map((k) => k.key).sort(),
    );
  });
});

describe("every sentence the server can emit renders", () => {
  const cases =
    vector<{ name: string; then: WireSentence[] }[]>("sentences.json");

  it.each(cases)("$name", ({ then }) => {
    const rendered = renderPick(pick(then), nameOf);
    expect(rendered).not.toBeNull();
    expect(rendered?.text).not.toMatch(/undefined|NaN|\{|\}/);
    expect(rendered?.text).not.toContain("\u0000");
    // One sentence per full stop, joined by the catalog's key.
    expect(rendered?.text.split(". ").length).toBe(then.length);
  });
});

describe("values are formatted by their type", () => {
  it("a person is the display name, as a part of its own so the dot can sit beside it", () => {
    const r = renderPick(
      pick([
        {
          key: "opening.square",
          args: { user: { user: "u3" }, clue: across17 },
        },
      ]),
      nameOf,
    );
    expect(r?.parts).toEqual([
      { user: "u3", name: "Cy Twombly" },
      { text: " placed the first square in 17 Across." },
    ]);
    expect(r?.text).toBe("Cy Twombly placed the first square in 17 Across.");
  });

  it("names a person it cannot resolve with analysis.unknownSolver", () => {
    const r = renderPick(
      pick([{ key: "wrongLetter.replaced", args: { user: { user: "gone" } } }]),
      nameOf,
    );
    expect(r?.parts[0]).toEqual({
      user: "gone",
      name: Copy.analysis.unknownSolver,
    });
  });

  it("a display name that holds message syntax is placed whole and splits nothing", () => {
    const r = renderPick(
      pick([{ key: "wrongLetter.erased", args: { user: { user: "odd" } } }]),
      (id) => (id === "odd" ? "{clue} \u00000\u0000" : null),
    );
    expect(r?.parts).toEqual([
      { user: "odd", name: "{clue} \u00000\u0000" },
      { text: " erased the wrong letter." },
    ]);
  });

  it("a clue is solve.clueName", () => {
    const r = renderPick(
      pick([
        {
          key: "opening.word",
          args: {
            clue: { clue: { number: 2, direction: "down" } },
            time: { time: 31.2 },
          },
        },
      ]),
      nameOf,
    );
    expect(r?.text).toBe("The first word, 2 Down, was finished at 0:31.");
    expect(r?.clues).toEqual([{ number: 2, direction: "down" }]);
  });

  it("a time is clock digits, floored to a second", () => {
    expect(clockDigits(0)).toBe("0:00");
    expect(clockDigits(59.99)).toBe("0:59");
    expect(clockDigits(812.4)).toBe("13:32");
    expect(clockDigits(3600)).toBe("1:00:00");
    expect(clockDigits(3725.9)).toBe("1:02:05");
  });

  it("a duration is clock digits, floored, and never under 0:01", () => {
    expect(spanDigits(0)).toBe("0:01");
    expect(spanDigits(0.4)).toBe("0:01");
    expect(spanDigits(94.4)).toBe("1:34");
    expect(spanDigits(5400)).toBe("1:30:00");
  });

  it("a count selects the plural and prints as digits", () => {
    const one = renderPick(
      pick([{ key: "run.finished", args: { count: { count: 1 } } }]),
      nameOf,
    );
    const many = renderPick(
      pick([{ key: "run.finished", args: { count: { count: 4 } } }]),
      nameOf,
    );
    expect(one?.text).toBe("That finished 1 word.");
    expect(many?.text).toBe("That finished 4 words.");
  });

  it("a count may select without printing, so the second sentence agrees with the first", () => {
    const args = (n: number) => ({
      count: { count: n },
      span: { duration: 8.2 },
    });
    expect(
      renderPick(
        pick([{ key: "writtenOver.rightAgain", args: args(1) }]),
        nameOf,
      )?.text,
    ).toBe("The square was right again within 0:08.");
    expect(
      renderPick(
        pick([{ key: "writtenOver.rightAgain", args: args(3) }]),
        nameOf,
      )?.text,
    ).toBe("The squares were right again within 0:08.");
  });

  it("a number prints as digits and selects nothing", () => {
    const r = renderPick(
      pick([
        {
          key: "check.tally",
          args: { approvals: { number: 1 }, electorate: { number: 3 } },
        },
      ]),
      nameOf,
    );
    expect(r?.text).toBe("1 of 3 approved.");
  });

  it("joins sentences in order with endgame.sentenceJoin, names kept as parts", () => {
    const r = renderPick(
      pick([
        { key: "silence.gap", args: { span: { duration: 245 } } },
        {
          key: "silence.next",
          args: { user: { user: "u2" }, clue: across17 },
        },
      ]),
      nameOf,
    );
    expect(r?.text).toBe(
      Copy.endgame.sentenceJoin({
        before: "Nobody typed for 4:05.",
        after: "Bo typed next in 17 Across.",
      }),
    );
    expect(r?.parts).toEqual([
      { text: "Nobody typed for 4:05. " },
      { user: "u2", name: "Bo" },
      { text: " typed next in 17 Across." },
    ]);
  });

  it("two people in one sentence are two parts, in the message's order", () => {
    const r = renderPick(
      pick([
        {
          key: "traded",
          args: {
            first: { user: "u1" },
            second: { user: "u2" },
            count: { count: 4 },
            clue: { clue: { number: 9, direction: "down" } },
          },
        },
      ]),
      nameOf,
    );
    expect(r?.parts).toEqual([
      { user: "u1", name: "Ada" },
      { text: " and " },
      { user: "u2", name: "Bo" },
      { text: " wrote over each other 4 times in 1 square in 9 Down." },
    ]);
  });
});

describe("a pick the device cannot say is dropped whole", () => {
  const good: WireSentence = {
    key: "silence.gap",
    args: { span: { duration: 245 } },
  };

  it("on a key it does not know, though the rest are known", () => {
    expect(
      renderPick(pick([good, { key: "silence.unheard", args: {} }]), nameOf),
    ).toBeNull();
  });

  it("on a key that is a group or a prototype name, not a sentence", () => {
    for (const key of ["silence", "constructor", "__proto__", "toString", ""])
      expect(renderPick(pick([{ key, args: {} }]), nameOf), key).toBeNull();
  });

  it("on a value type it does not know", () => {
    expect(
      renderPick(
        pick([good, { key: "silence.gap", args: { span: { fortnights: 2 } } }]),
        nameOf,
      ),
    ).toBeNull();
  });

  it("on a value with no member, or more than one", () => {
    expect(
      renderPick(pick([{ key: "silence.gap", args: { span: {} } }]), nameOf),
    ).toBeNull();
    expect(
      renderPick(
        pick([
          { key: "silence.gap", args: { span: { duration: 4, time: 4 } } },
        ]),
        nameOf,
      ),
    ).toBeNull();
  });

  it("on an argument the message declares and the sentence lacks", () => {
    expect(
      renderPick(
        pick([{ key: "opening.square", args: { user: { user: "u1" } } }]),
        nameOf,
      ),
    ).toBeNull();
  });

  it("on a value that is not what its type says", () => {
    const bad: unknown[] = [
      { duration: "94" },
      { duration: -1 },
      { duration: Number.NaN },
    ];
    for (const span of bad)
      expect(
        renderPick(pick([{ key: "silence.gap", args: { span } }]), nameOf),
      ).toBeNull();
    expect(
      renderPick(
        pick([{ key: "run.finished", args: { count: { count: 1.5 } } }]),
        nameOf,
      ),
    ).toBeNull();
    expect(
      renderPick(
        pick([
          {
            key: "opening.word",
            args: {
              clue: { clue: { number: 2, direction: "diagonal" } },
              time: { time: 3 },
            },
          },
        ]),
        nameOf,
      ),
    ).toBeNull();
  });

  it("on words where the message wants a number, or a number where it wants words", () => {
    expect(
      renderPick(
        pick([{ key: "run.finished", args: { count: { user: "u1" } } }]),
        nameOf,
      ),
    ).toBeNull();
    expect(
      renderPick(
        pick([{ key: "silence.gap", args: { span: { count: 3 } } }]),
        nameOf,
      ),
    ).toBeNull();
  });

  it("but not on a kind or a slot it has never heard of, when it knows the keys", () => {
    const r = renderPick(
      pick([good], { kind: "eclipse", slot: "weather" }),
      nameOf,
    );
    expect(r?.text).toBe("Nobody typed for 4:05.");
  });

  it("and not on an argument the message does not use", () => {
    const r = renderPick(
      pick([
        {
          key: "silence.gap",
          args: { span: { duration: 245 }, later: { count: 2 } },
        },
      ]),
      nameOf,
    );
    expect(r?.text).toBe("Nobody typed for 4:05.");
  });

  it("a pick with no sentence has nothing to say and is dropped", () => {
    expect(renderPick(pick([]), nameOf)).toBeNull();
  });
});
