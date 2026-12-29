// The asks wire (PROTOCOL.md section 12h). First what may not be in it: INV-6 here means no letter, no
// pattern of a word, no board and no room's invite code, for a person who may be outside the room. The
// clue's own words are what an ask is about. Then the readers.
import { describe, expect, it } from "vitest";
import type { AskForAndroid, AskPayload } from "./notification";
import {
  readAskRequest,
  readAsks,
  readMuteAsks,
  readRoomAsks,
  readEndAsks,
} from "./read";
import { ASK_ERRORS } from "./wire";
import type { AskedNotice, Asks, RoomAsks } from "./wire";

// --- INV-6, checked by `pnpm typecheck` ---

/** Every field name in T, at any depth. */
type FieldsIn<T> = T extends string | number | boolean | null | undefined
  ? never
  : T extends readonly (infer U)[]
    ? FieldsIn<U>
    : { [K in keyof T]-?: K | FieldsIn<T[K]> }[keyof T];
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** All an answer may hold. A new field fails to compile until it is written here. */
type Allowed =
  | ("rooms" | "gameId" | "name" | "title" | "rows" | "cols" | "mask")
  | ("inRoom" | "muted" | "asks")
  | ("clue" | "number" | "direction" | "text")
  | ("by" | "userId" | "avatarUrl" | "slot" | "askedAt" | "wasFilled");
const answers: Same<FieldsIn<Asks | RoomAsks>, Allowed> = true;

/** The notice names a clue and does not say it: the room has the puzzle. */
const notice: Same<
  FieldsIn<AskedNotice>,
  "type" | "by" | "clue" | "number" | "direction" | "askedAt" | "wasFilled"
> = true;

/** What Apple and Google are sent, and a lock screen shows. */
const apple: Same<
  FieldsIn<AskPayload>,
  | ("aps" | "alert" | "title" | "body" | "sound" | "category")
  | ("interruption-level" | "thread-id")
  | ("ask" | "gameId" | "clue" | "number" | "direction")
> = true;
const google: Same<
  FieldsIn<AskForAndroid["data"]>,
  | ("about" | "gameId" | "number" | "direction" | "at")
  | ("sound" | "title" | "body")
> = true;

const GAME = "b1000000-0000-4000-8000-000000000001";
const ask = {
  clue: { number: 36, direction: "down", text: "Sharp turn" },
  by: { userId: "u1", name: "Greg", avatarUrl: null, slot: 4 },
  askedAt: "2026-12-27T20:00:00.000Z",
  wasFilled: false,
};
const room = {
  gameId: GAME,
  name: null,
  title: "Tuesday Mini",
  rows: 3,
  cols: 3,
  mask: ["..#", "...", "#.."],
  inRoom: false,
  muted: false,
  asks: [ask],
};

describe("INV-6: an ask has nowhere to put a letter, a pattern or a room's code", () => {
  it("INV-6: the closed lists of fields compile", () => {
    // `pnpm typecheck` is the check. This keeps the symbols alive.
    expect([answers, notice, apple, google]).not.toContain(false);
  });

  it("INV-6: one that a wrong server sent goes no further than the reader", () => {
    const planted = {
      ...room,
      inviteCode: "ABCD2345",
      asks: [
        {
          ...ask,
          pattern: "E__OW",
          clue: { ...ask.clue, answer: "ELBOW", cells: ["E"] },
        },
      ],
    };
    expect(readAsks({ rooms: [planted] })).toEqual({ rooms: [room] });
    expect(readRoomAsks(planted)).toEqual({ muted: false, asks: [ask] });
  });

  it("INV-6: a mask with a letter in it is not one, and its room is dropped alone", () => {
    const lettered = { ...room, mask: ["..#", "E..", "#.."] };
    expect(readAsks({ rooms: [lettered, room] })).toEqual({ rooms: [room] });
  });
});

describe("reading an answer (section 14)", () => {
  it("an ask that does not read is dropped alone", () => {
    const strange = { ...ask, clue: { ...ask.clue, direction: "diagonal" } };
    expect(readRoomAsks({ muted: true, asks: [strange, ask] })).toEqual({
      muted: true,
      asks: [ask],
    });
  });

  it("one from a server that does not say was about an open clue", () => {
    const { wasFilled, ...older } = ask;
    expect(readRoomAsks({ muted: false, asks: [older] })?.asks).toEqual([
      { ...older, wasFilled },
    ]);
  });

  it("an answer that is not the right shape at all is null", () => {
    for (const wrong of [null, [], "x", {}, { asks: [] }, { muted: false }])
      expect(readRoomAsks(wrong)).toBeNull();
    for (const wrong of [null, [], {}, { rooms: {} }])
      expect(readAsks(wrong)).toBeNull();
  });
});

describe("reading a request", () => {
  it("an ask names one person and one clue, and nothing else is kept", () => {
    const clue = { number: 36, direction: "down" };
    expect(
      readAskRequest({ userId: "u2", clue: { ...clue, text: "x" }, why: "?" }),
    ).toEqual({ userId: "u2", clue });
    for (const wrong of [
      null,
      { userId: "u2" },
      { clue },
      { userId: 2, clue },
      { userId: "u2", clue: { number: "36", direction: "down" } },
      { userId: "u2", clue: { number: 36, direction: "Down" } },
      { userId: "u2", clue: { number: -1, direction: "down" } },
      { userId: "u2", clue: { number: 1.5, direction: "down" } },
    ])
      expect(readAskRequest(wrong)).toBeNull();
  });

  it("an app says whether the clue is filled in, or says nothing", () => {
    const one = { userId: "u2", clue: { number: 36, direction: "down" } };
    for (const filled of [true, false])
      expect(readAskRequest({ ...one, filled })).toEqual({ ...one, filled });
    expect(readAskRequest({ ...one, filled: "yes" })).toBeNull();
  });

  it("having been on a clue, or dismissing one, names the clue and the latest ask", () => {
    const one = {
      clue: { number: 36, direction: "down" },
      askedAt: ask.askedAt,
    };
    expect(readEndAsks({ ...one, by: "u1" })).toEqual(one);
    for (const wrong of [
      null,
      {},
      { clue: one.clue },
      { ...one, askedAt: "now" },
    ])
      expect(readEndAsks(wrong)).toBeNull();
  });

  it("the switch is on or muted", () => {
    expect(readMuteAsks({ notifications: "muted" })).toEqual({
      notifications: "muted",
    });
    expect(readMuteAsks({ notifications: "on" })).toEqual({
      notifications: "on",
    });
    for (const wrong of [
      null,
      {},
      { notifications: true },
      { notifications: "quiet" },
    ])
      expect(readMuteAsks(wrong)).toBeNull();
  });
});

it("each code has its status", () => {
  expect(ASK_ERRORS).toEqual({
    CLUE_NOT_FOUND: 404,
    ASK_ENDED: 409,
    CANNOT_ASK: 422,
  });
});
