// The room chrome's code-keyed lines (copy/room.yaml, copy/common.yaml): which key each state
// reads, never the English itself.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import {
  connectionLine,
  presenceSummary,
  removeTitle,
  roomTitle,
  watchingLine,
} from "./roomLines";

describe("roomTitle", () => {
  it("is the room's name when it has one", () => {
    expect(roomTitle("Sunday themeless", 15, 15)).toBe("Sunday themeless");
  });

  it("falls back to common.untitledRoom by width and height, the lobby card's words", () => {
    expect(roomTitle(null, 21, 15)).toBe(
      Copy.common.untitledRoom({ cols: 21, rows: 15 }),
    );
  });
});

describe("connectionLine", () => {
  it("reads room.connection.catchingUp while resyncing after a gap", () => {
    expect(connectionLine("resyncing")).toBe(Copy.room.connection.catchingUp);
  });

  it("reads room.connection.reconnecting while the connection is lost", () => {
    expect(connectionLine("reconnecting")).toBe(
      Copy.room.connection.reconnecting,
    );
  });

  it("reads room.connection.reconnecting for any other state the pill outlives", () => {
    expect(connectionLine("connecting")).toBe(
      Copy.room.connection.reconnecting,
    );
    expect(connectionLine("live")).toBe(Copy.room.connection.reconnecting);
  });
});

describe("presenceSummary", () => {
  it("counts the solvers alone while nobody watches", () => {
    expect(presenceSummary(3, 0)).toBe(
      Copy.room.presence.solving({ count: 3 }),
    );
  });

  it("joins both counts in room.presence.summary once someone watches", () => {
    expect(presenceSummary(1, 2)).toBe(
      Copy.room.presence.summary({
        solving: Copy.room.presence.solving({ count: 1 }),
        watching: Copy.room.presence.watching({ count: 2 }),
      }),
    );
  });
});

describe("watchingLine", () => {
  it("is absent while nobody watches", () => {
    expect(watchingLine([])).toBeNull();
  });

  it("names one watcher with room.presence.watchingOne", () => {
    expect(watchingLine(["Cleo"])).toBe(
      Copy.room.presence.watchingOne({ name: "Cleo" }),
    );
  });

  it("counts two or more with room.presence.watching", () => {
    expect(watchingLine(["Cleo", "Zed", "Fay"])).toBe(
      Copy.room.presence.watching({ count: 3 }),
    );
  });
});

describe("removeTitle", () => {
  it("names the person in room.roster.remove.title", () => {
    expect(removeTitle("Ben")).toBe(
      Copy.room.roster.remove.title({ name: "Ben" }),
    );
  });

  it("reads room.unnamedPerson for a blank or missing name", () => {
    const unnamed = Copy.room.roster.remove.title({
      name: Copy.room.unnamedPerson,
    });
    expect(removeTitle("")).toBe(unnamed);
    expect(removeTitle("   ")).toBe(unnamed);
    expect(removeTitle(undefined)).toBe(unnamed);
  });
});
