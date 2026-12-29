// @vitest-environment happy-dom
// Dismissing a clue, with a while to undo it (design/solve/ASKING.md A26). What it ends is
// vectors/asks/standing.json, `dismissed`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EndAsksRequest } from "@crossy/protocol";
import { UNDO_MS } from "../crews/leaving";
import { Dismissals } from "./dismissals";
import type { DismissedLine } from "./dismissals";
import { askBy } from "./fixture";
import { latestOfEach } from "./marks";

const EARLY = "2026-12-28T20:00:00.000Z";
const LATE = "2026-12-28T20:05:00.000Z";
const greg = askBy("greg", 36, "down", EARLY);
const ana = askBy("ana", 36, "down", LATE);
const other = askBy("ana", 4, "across", EARLY);

let shown: Map<string, DismissedLine>;
let sent: EndAsksRequest[];
let ok: (one: EndAsksRequest) => boolean;
let visible: DocumentVisibilityState;
let all: Dismissals;

beforeEach(() => {
  vi.useFakeTimers();
  shown = new Map();
  sent = [];
  ok = () => true;
  visible = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visible,
  );
  all = new Dismissals({
    show: (id, line) => void shown.set(id, line),
    hide: (id) => void shown.delete(id),
  });
  all.belongTo("me");
});
afterEach(() => {
  all.belongTo("nobody");
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const dismiss = (gameId: string, asks: readonly (typeof greg)[]) =>
  all.dismiss({
    gameId,
    clues: latestOfEach(asks),
    send: (one) => {
      sent.push(one);
      return Promise.resolve({ ok: ok(one) });
    },
  });
const line = () => [...shown.values()].at(-1)!;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("A26 dismissing", () => {
  it("A26: ends all that was asked about the clue at once, and the server hears after 8 seconds", async () => {
    const heard = vi.fn();
    all.subscribe(heard);
    dismiss("g1", [ana, greg]);
    expect(heard).toHaveBeenCalled();
    expect(all.without("g1", [ana, greg, other])).toEqual([other]);
    expect(all.without("g2", [greg])).toEqual([greg]);
    expect(line().message).toBe("Dismissed 36 Down");
    await pass(UNDO_MS - 1);
    expect(sent).toEqual([]);
    await pass(1);
    expect(sent).toEqual([
      { clue: { number: 36, direction: "down" }, askedAt: LATE },
    ]);
    expect(shown.size).toBe(0);
    // A read that was on its way may still have them.
    expect(all.without("g1", [ana, greg])).toEqual([]);
  });

  it("A26: one that arrives meanwhile is a new ask", () => {
    dismiss("g1", [greg]);
    expect(all.without("g1", [ana, greg])).toEqual([ana]);
  });

  it("A26: Undo brings back everything and sends nothing, ever", async () => {
    dismiss("g1", [ana, greg, other]);
    expect(line().message).toBe("Dismissed 2 clues");
    line().onUndo();
    expect(all.without("g1", [ana, greg, other])).toEqual([ana, greg, other]);
    expect(shown.size).toBe(0);
    await pass(UNDO_MS * 2);
    expect(sent).toEqual([]);
  });

  it("A26: waits for as long as the line is held", async () => {
    dismiss("g1", [greg]);
    await pass(UNDO_MS - 10);
    line().onHold(true);
    await pass(UNDO_MS * 5);
    expect(sent).toEqual([]);
    line().onHold(false);
    await pass(UNDO_MS);
    expect(sent).toHaveLength(1);
  });

  it.each([
    ["the line is put away", () => line().onAway()],
    ["the room is left", () => void all.sendNow("g1")],
    [
      "the page is hidden",
      () => {
        visible = "hidden";
        document.dispatchEvent(new Event("visibilitychange"));
      },
    ],
    ["the page goes", () => window.dispatchEvent(new Event("pagehide"))],
    ["somebody else is reading", () => all.belongTo("you")],
  ])("A26: the server hears at once when %s, and once", async (_, end) => {
    dismiss("g1", [greg, other]);
    end();
    expect(sent).toHaveLength(2);
    await pass(UNDO_MS * 2);
    expect(sent).toHaveLength(2);
    expect(shown.size).toBe(0);
  });

  it("A26: leaving one room says nothing yet of another", () => {
    dismiss("g1", [greg]);
    void all.sendNow("g2");
    expect(sent).toEqual([]);
  });

  it("A26: what the server did not hear is simply still there, and only that", async () => {
    ok = (one) => one.clue.number === 4;
    dismiss("g1", [greg, other]);
    await pass(UNDO_MS);
    expect(all.without("g1", [greg, other])).toEqual([greg]);
    expect(shown.size).toBe(0);
  });

  it("A26: two dismissals are two lines, each with its own Undo", () => {
    dismiss("g1", [greg]);
    const first = line();
    dismiss("g1", [other]);
    expect(shown.size).toBe(2);
    first.onUndo();
    expect(all.without("g1", [greg, other])).toEqual([greg]);
  });
});
