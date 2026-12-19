// The activity glow (owner ruling 2026-12-19): a person is lit while they typed or moved in the last
// minute, then rests. Pure: the clock arrives as data.
import { describe, expect, it } from "vitest";
import type { Cursor } from "@crossy/protocol";
import {
  ACTIVE_MS,
  NO_ACTIVITY,
  activeAt,
  cursorMoves,
  noteActive,
} from "./activity";

const cursor = (
  userId: string,
  cell: number,
  direction: Cursor["direction"] = "across",
): Cursor => ({ userId, cell, direction });

describe("activity", () => {
  it("lights a person for a minute after they typed or moved, then lets them rest", () => {
    const a = noteActive(NO_ACTIVITY, "ada", 1_000);
    expect(activeAt(a, 1_000 + ACTIVE_MS - 1).has("ada")).toBe(true);
    expect(activeAt(a, 1_000 + ACTIVE_MS).has("ada")).toBe(false);
  });

  it("is a minute exactly: the owner's window", () => {
    expect(ACTIVE_MS).toBe(60_000);
  });

  it("keeps the newest moment and never moves it back", () => {
    let a = noteActive(NO_ACTIVITY, "ada", 5_000);
    a = noteActive(a, "ada", 2_000);
    expect(a.get("ada")).toBe(5_000);
  });

  it("never writes the map it was given", () => {
    const before = noteActive(NO_ACTIVITY, "ada", 1);
    noteActive(before, "bo", 2);
    expect(before.has("bo")).toBe(false);
  });

  it("a cursor that moves square or direction is activity; one that stays is not", () => {
    const before = new Map([
      ["ada", cursor("ada", 3)],
      ["bo", cursor("bo", 7)],
      ["cy", cursor("cy", 9)],
    ]);
    const after = new Map([
      ["ada", cursor("ada", 4)],
      ["bo", cursor("bo", 7)],
      ["cy", cursor("cy", 9, "down")],
      ["dee", cursor("dee", 1)],
    ]);
    expect(cursorMoves(before, after).sort()).toEqual(["ada", "cy", "dee"]);
  });

  it("the first reading moves nobody: a TV that just opened does not know when anyone moved", () => {
    expect(cursorMoves(null, new Map([["ada", cursor("ada", 1)]]))).toEqual([]);
  });
});
