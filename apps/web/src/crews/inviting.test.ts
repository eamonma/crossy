// @vitest-environment happy-dom
// When the server hears that a crew is invited (PROTOCOL.md section 12d, "Inviting a crew midway"): once the
// time to undo it has passed, at once when the page may be gone by then, and never after Undo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrewAndPuzzle, RoomCrew } from "@crossy/protocol";
import type { Answer } from "./api";
import { crew } from "./crews.test-util";
import { CrewInviting } from "./inviting";
import { UNDO_MS } from "./leaving";

const sunday = crew();
const office = crew({ crewId: "c2", name: "Office crew" });
const has = (one: typeof sunday): RoomCrew => ({
  crewId: one.crewId,
  name: one.name,
  people: one.people,
  canRemovePuzzle: false,
});
const answered = (puzzleIn: RoomCrew | null): Answer<CrewAndPuzzle> => ({
  ok: true,
  value: { crew: sunday, puzzleIn },
});
const send =
  vi.fn<(one: { crewId: string }) => Promise<Answer<CrewAndPuzzle>>>();
const told = vi.fn();
let inviting: CrewInviting;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  send.mockImplementation(() => Promise.resolve(answered(has(sunday))));
  inviting = new CrewInviting({ send, told });
});
afterEach(() => vi.useRealTimers());
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("inviting a crew, with a while to undo it", () => {
  it("is held for as long as a leaving, then sent once, and says what became of it", async () => {
    inviting.invite(sunday);
    inviting.invite(office);
    await pass(UNDO_MS - 1);
    expect(inviting.now()).toEqual({ phase: "held", crew: sunday });
    expect(send).not.toHaveBeenCalled();
    await pass(1);
    expect(send.mock.calls).toEqual([[sunday]]);
    expect(inviting.now()).toEqual({
      phase: "done",
      crew: has(sunday),
      first: false,
    });
    expect(told).toHaveBeenCalledExactlyOnceWith(inviting.now());
  });

  it("Undo sends nothing, then or when the page goes", async () => {
    inviting.invite(sunday);
    inviting.undo();
    expect(inviting.now()).toEqual({ phase: "resting" });
    window.dispatchEvent(new Event("pagehide"));
    await pass(UNDO_MS * 2);
    expect(send).not.toHaveBeenCalled();
    // And another can be invited after it.
    inviting.invite(office);
    await pass(UNDO_MS);
    expect(send.mock.calls).toEqual([[office]]);
  });

  it("the keyboard on Undo holds the time, which starts again when it goes", async () => {
    inviting.invite(sunday);
    await pass(UNDO_MS - 1);
    inviting.hold(true);
    await pass(UNDO_MS * 3);
    inviting.hold(false);
    await pass(UNDO_MS - 1);
    expect(send).not.toHaveBeenCalled();
    await pass(1);
    expect(send).toHaveBeenCalledOnce();
    inviting.hold(false);
    await pass(UNDO_MS);
    expect(send).toHaveBeenCalledOnce();
  });

  it("is sent at once when the page is closed or the reader goes out of the room", async () => {
    inviting.invite(sunday);
    window.dispatchEvent(new Event("pagehide"));
    expect(send).toHaveBeenCalledOnce();
    await pass(UNDO_MS);
    await inviting.sendNow();
    expect(send).toHaveBeenCalledOnce();
  });

  it("is not sent once the puzzle is over", async () => {
    inviting.invite(sunday);
    inviting.forget();
    await pass(UNDO_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("says when another crew was first, by name only to somebody in it", async () => {
    send.mockResolvedValueOnce(answered(has(office)));
    inviting.invite(sunday);
    await inviting.sendNow();
    expect(inviting.now()).toEqual({
      phase: "done",
      crew: has(office),
      first: true,
    });
    inviting.forget();
    send.mockResolvedValueOnce(answered(null));
    inviting.invite(sunday);
    await inviting.sendNow();
    expect(inviting.now()).toEqual({
      phase: "resting",
      failed: { crew: sunday },
    });
  });

  it("a refusal, and no answer at all, leave the crew to invite again", async () => {
    const no = { ok: false, why: "busy", body: {} } as const;
    send.mockResolvedValueOnce(no as unknown as Answer<CrewAndPuzzle>);
    inviting.invite(sunday);
    await inviting.sendNow();
    expect(inviting.now()).toMatchObject({
      phase: "resting",
      failed: { crew: sunday, why: { why: "busy" } },
    });
    send.mockRejectedValueOnce(new Error("gone"));
    inviting.invite(sunday);
    await inviting.sendNow();
    expect(inviting.now()).toMatchObject({
      failed: { why: { why: "offline" } },
    });
    expect(told).toHaveBeenCalledTimes(2);
  });
});
