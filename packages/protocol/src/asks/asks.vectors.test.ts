// Runs every case of vectors/asks (PROTOCOL.md section 12h) against the functions beside this file. The
// vectors were written first and outrank them (CLAUDE.md). A `then` is exact, so each result is compared
// whole.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodeServerMessage } from "../codec";
import {
  askLine,
  askNotification,
  askNotificationForAndroid,
} from "./notification";
import type { AskForAndroid, AskSent, AskToSend } from "./notification";
import { askMuted, askSounds } from "./phone";
import type { AskMuting } from "./phone";
import {
  askDismissed,
  askGone,
  askJoin,
  askListed,
  askOutcome,
  askStands,
  askWasFilled,
  isFilledIn,
} from "./rules";
import type {
  StandingAskFacts,
  AskOutcome,
  AskRequestFacts,
  JoinByAsk,
} from "./rules";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../vectors/asks",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;

interface Case<G, T> {
  readonly name: string;
  readonly given: G;
  readonly then: T;
}

/** Every case is a test, and none is skipped without a word: the count is pinned beside the call. */
function each<C extends { readonly name: string }>(
  title: string,
  cases: readonly C[],
  count: number,
  run: (one: C) => void,
): void {
  describe(title, () => {
    it("has every case", () => expect(cases).toHaveLength(count));
    for (const one of cases) it(one.name, () => run(one));
  });
}

it("knows every file in the folder", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "filled.json",
    "notification.json",
    "phone.json",
    "receive.json",
    "standing.json",
    "who.json",
  ]);
});

each(
  "who can ask whom",
  read<{ cases: Case<AskRequestFacts, AskOutcome>[] }>("who.json").cases,
  17,
  ({ given, then }) => expect(askOutcome(given)).toEqual(then),
);

const standing = read<{
  asks: Case<
    StandingAskFacts & { filled: boolean; wasFilled: boolean },
    { stands: boolean; listed: boolean }
  >[];
  wasFilled: Case<
    { said: boolean | null; board: boolean },
    { wasFilled: boolean }
  >[];
  visited: Case<
    { wasFilled: boolean; askedAt: string; visited: string },
    { gone: boolean }
  >[];
  dismissed: Case<{ askedAt: string; dismissed: string }, { gone: boolean }>[];
  join: Case<
    { inRoom: boolean; barred: boolean; asked: boolean },
    { join: JoinByAsk }
  >[];
}>("standing.json");
each("an ask stands", standing.asks, 14, ({ given, then }) => {
  expect({
    stands: askStands(given),
    listed: askListed(given, given),
  }).toEqual(then);
});
each("the clue was filled in", standing.wasFilled, 4, ({ given, then }) =>
  expect(askWasFilled(given.said, given.board)).toBe(then.wasFilled),
);
each("having been on the clue", standing.visited, 5, ({ given, then }) =>
  expect(askGone(given, given.visited)).toBe(then.gone),
);
each("dismissing the clue", standing.dismissed, 6, ({ given, then }) =>
  expect(askDismissed(given, given.dismissed)).toBe(then.gone),
);
each("INV-6: coming in by an ask", standing.join, 5, ({ given, then }) =>
  expect(askJoin(given)).toBe(then.join),
);

each(
  "INV-6: filled in, and never right",
  read<{
    cases: Case<
      {
        cells: number[];
        board: Record<string, { v: string | null }>;
      },
      { filled: boolean }
    >[];
  }>("filled.json").cases,
  8,
  ({ given, then }) =>
    expect(
      isFilledIn(
        given.cells.map(
          (cell) => (given.board[String(cell)]?.v ?? null) !== null,
        ),
      ),
    ).toBe(then.filled),
);

const phone = read<{
  muted: Case<AskMuting, { muted: boolean }>[];
  sounds: Case<
    { soundedAt: string | null; now: string },
    { sounds: boolean }
  >[];
}>("phone.json");
each("muted", phone.muted, 12, ({ given, then }) =>
  expect(askMuted(given)).toBe(then.muted),
);
each("makes a sound", phone.sounds, 5, ({ given, then }) =>
  expect(askSounds(given.soundedAt, given.now)).toBe(then.sounds),
);

const notification = read<{
  line: Case<{ text: string }, { body: string | null }>[];
  made: Case<AskToSend, AskSent>[];
  madeAndroid: Case<AskToSend, AskForAndroid>[];
}>("notification.json");
each("the clue's line", notification.line, 9, ({ given, then }) =>
  expect(askLine(given.text)).toBe(then.body),
);
each("what Apple is sent", notification.made, 3, ({ given, then }) =>
  expect(askNotification(given)).toEqual(then),
);
each("what Google is sent", notification.madeAndroid, 3, ({ given, then }) =>
  expect(askNotificationForAndroid(given)).toEqual(then),
);

each(
  "the notice",
  read<
    {
      name: string;
      frame: unknown;
      then: { notice: unknown } | { malformed: true };
    }[]
  >("receive.json"),
  11,
  ({ frame, then }) => {
    const decoded = decodeServerMessage(frame);
    if ("malformed" in then)
      expect(decoded).toMatchObject({
        ok: false,
        error: { kind: "malformed" },
      });
    else expect(decoded).toEqual({ ok: true, value: then.notice });
  },
);
