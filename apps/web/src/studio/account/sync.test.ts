// One puzzle and its account copy, step by step, as ARCHITECTURE.md section 4.3 tells it. No clock,
// network or storage: events go in and what to do comes out.
import { describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import type { Merge, StudioDocument, SyncRecord } from "../contracts";
import { alwaysClash } from "./memoryAccount.test-util";
import {
  AT_MOST_MS,
  QUIET_MS,
  dueAt,
  recordOf,
  start,
  statusOf,
  step,
} from "./sync";
import type { Effect, SyncEvent, SyncState } from "./sync";

const doc = (row: string): StudioDocument => drawn([row]);
const BASE = doc("...");
const NEW: SyncRecord = { base: null, sent: null };
const at = (revision: number, document: StudioDocument): SyncRecord => ({
  base: { revision, document },
  sent: null,
});

/** A puzzle being synced, with the documents drawn. */
function puzzle(record: SyncRecord, row: string, merge: Merge = alwaysClash) {
  let now = 0;
  let state: SyncState = start(record, doc(row), now);
  const put = (event: SyncEvent): string[] => {
    const [next, effects] = step(state, event, { now, merge });
    state = next;
    return effects.map(told);
  };
  return {
    put,
    /** Go on by this long, and do what is due. */
    wait(ms: number): string[] {
      now += ms;
      return put({ type: "tick" });
    },
    type: (typed: string) => put({ type: "edited", document: doc(typed) }),
    due: () => dueAt(state),
    record: () => recordOf(state),
    status: () => statusOf(state).status,
  };
}
const told = (effect: Effect): string => {
  switch (effect.type) {
    case "keep":
    case "clashed":
    case "forget":
      return effect.type;
    case "show":
      return `show ${drawing(effect.document)[0]}`;
    case "ask": {
      const { call } = effect;
      if (call.to === "open") return `open unless ${call.known}`;
      if (call.to === "restore") return "restore";
      const { document, from, keepPrevious } = call.sent;
      return `save ${drawing(document)[0]} over ${from}${keepPrevious ? ", keeping it" : ""}`;
    }
  }
};
const saved = (revision: number): SyncEvent => ({
  type: "answered",
  answer: { status: "saved", revision },
});
const opened = (revision: number, row: string): SyncEvent => ({
  type: "answered",
  answer: { status: "opened", revision, document: doc(row), savedAt: 0 },
});
const answer = (
  status:
    | "changedElsewhere"
    | "deleted"
    | "gone"
    | "tooNew"
    | "offline"
    | "notSignedIn"
    | "unchanged"
    | "restored",
): SyncEvent => ({ type: "answered", answer: { status } });

describe("saving a puzzle in the account", () => {
  it("creates a new puzzle at once", () => {
    const p = puzzle(NEW, "C..");
    expect(p.wait(0)).toEqual(["keep", "save C.. over null"]);
    expect(p.put(saved(1))).toEqual(["keep"]);
    expect(p.record()).toEqual(at(1, doc("C..")));
    expect(p.status()).toBe("saved");
  });

  it("does not make a first save wait for the maker to stop typing", () => {
    const p = puzzle(NEW, "C..");
    p.type("CA.");
    expect(p.wait(0)).toEqual(["keep", "save CA. over null"]);
  });

  it("does wait once a first save was refused, so typing does not ask at every letter", () => {
    const p = puzzle(NEW, "C..");
    p.wait(0);
    p.put({
      type: "answered",
      answer: { status: "refused", reason: "tooMany" },
    });
    p.type("CA.");
    p.type("CAT");
    expect(p.wait(QUIET_MS - 1)).toEqual([]);
    expect(p.wait(1)).toEqual(["keep", "save CAT over null"]);
  });

  it("does not look for a puzzle the account was never given", () => {
    const p = puzzle(NEW, "C..");
    expect(p.put({ type: "look" })).toEqual([]);
    expect(p.wait(0)).toEqual(["keep", "save C.. over null"]);
  });

  it("sends two seconds after the last change, and at least every ten while they keep coming", () => {
    const p = puzzle(at(3, BASE), "...");
    p.type("C..");
    expect(p.status()).toBe("saving");
    expect(p.wait(QUIET_MS - 1)).toEqual([]);
    p.type("CA.");
    expect(p.wait(QUIET_MS - 1)).toEqual([]);
    expect(p.wait(1)).toEqual(["keep", "save CA. over 3"]);
    p.put(saved(4));

    let sent: string[] = [];
    let waited = 0;
    for (let i = 0; sent.length === 0; i += 1) {
      p.type(i % 2 === 0 ? "CAT" : "CAB");
      sent = p.wait(1000);
      waited += 1000;
    }
    expect(waited).toBe(AT_MOST_MS);
  });

  it("sends nothing for a change that was taken back", () => {
    const p = puzzle(at(3, BASE), "...");
    p.type("C..");
    p.type("...");
    expect(p.wait(AT_MOST_MS)).toEqual(["keep"]);
    expect(p.status()).toBe("saved");
    expect(p.due()).toBeNull();
  });

  it("sends what was typed while a save was on its way", () => {
    const p = puzzle(at(3, BASE), "C..");
    expect(p.wait(0)).toEqual(["keep", "save C.. over 3"]);
    p.type("CA.");
    expect(p.wait(AT_MOST_MS)).toEqual([]);
    expect(p.put(saved(4))).toEqual(["keep", "save CA. over 4"]);
  });

  it("INV-S6: remembers what it sent before sending, and sends that again until it hears", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    expect(p.record().sent).toEqual({
      document: doc("C.."),
      from: 3,
      keepPrevious: false,
    });
    p.type("CA.");
    expect(p.put(answer("offline"))).toEqual([]);
    expect(p.status()).toBe("offline");
    expect(p.wait(p.due()!)).toEqual(["save C.. over 3"]);
    expect(p.put(saved(4))).toEqual(["keep", "save CA. over 4"]);
  });

  it("takes up a save that a closed page never heard about", () => {
    const sent = { document: doc("C.."), from: 3, keepPrevious: false };
    const p = puzzle({ base: { revision: 3, document: BASE }, sent }, "CA.");
    expect(p.wait(0)).toEqual(["save C.. over 3"]);
    // It had landed: the account has it as revision 4 and says so again.
    expect(p.put(saved(4))).toEqual(["keep", "save CA. over 4"]);
  });

  it("waits longer after each failure, as long as the account asks, and not once back online", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    const waits: number[] = [];
    let now = 0;
    for (let i = 0; i < 8; i += 1) {
      p.put(answer("offline"));
      const next = p.due()! - now;
      now += next;
      waits.push(next);
      expect(p.wait(next)).toEqual(["save C.. over 3"]);
    }
    expect(waits).toEqual([...waits].sort((a, b) => a - b));
    expect(waits.at(-1)).toBeLessThanOrEqual(60_000);
    p.put({
      type: "answered",
      answer: { status: "offline", retryAfterMs: 90_000 },
    });
    expect(p.due()! - now).toBe(90_000);
    expect(p.put({ type: "now" })).toEqual(["save C.. over 3"]);
  });
});

describe("a puzzle changed on another device", () => {
  it("shows the other device's changes when there are none here", () => {
    const p = puzzle(at(3, BASE), "...");
    expect(p.put({ type: "look" })).toEqual(["open unless 3"]);
    expect(p.put(opened(4, "D.."))).toEqual(["show D..", "keep"]);
    expect(p.record()).toEqual(at(4, doc("D..")));
    expect(p.put({ type: "look" })).toEqual(["open unless 4"]);
    expect(p.put(answer("unchanged"))).toEqual([]);
    expect(p.status()).toBe("saved");
  });

  it("INV-S6: merges when it can, shows it, and saves the result", () => {
    const merge = vi.fn<Merge>(() => ({
      status: "merged",
      document: doc("C.D"),
    }));
    const p = puzzle(at(3, BASE), "C..", merge);
    p.wait(0);
    expect(p.put(answer("changedElsewhere"))).toEqual(["open unless null"]);
    expect(p.put(opened(4, "..D"))).toEqual([
      "show C.D",
      "keep",
      "save C.D over 4",
    ]);
    expect(merge).toHaveBeenCalledWith(BASE, doc("C.."), doc("..D"));
    expect(p.put(saved(5))).toEqual(["keep"]);
  });

  it("INV-S6: a clash keeps what is here, and the other copy as a version", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    p.put(answer("changedElsewhere"));
    expect(p.put(opened(4, "D.."))).toEqual([
      "keep",
      "save C.. over 4, keeping it",
    ]);
    expect(p.put(saved(5))).toEqual(["keep", "clashed"]);
    expect(p.record()).toEqual(at(5, doc("C..")));
  });

  it("INV-S6: a clash that is overtaken is judged again from the same start", () => {
    const merge = vi.fn<Merge>(alwaysClash);
    const p = puzzle(at(3, BASE), "C..", merge);
    p.wait(0);
    p.put(answer("changedElsewhere"));
    p.put(opened(4, "D.."));
    p.put(answer("changedElsewhere"));
    expect(p.put(opened(5, "E.."))).toEqual([
      "keep",
      "save C.. over 5, keeping it",
    ]);
    expect(merge).toHaveBeenLastCalledWith(BASE, doc("C.."), doc("E.."));
  });

  it("finds its own save there, and goes on from it", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    p.type("CA.");
    p.put(answer("changedElsewhere"));
    expect(p.put(opened(4, "C.."))).toEqual(["keep"]);
    expect(p.wait(QUIET_MS)).toEqual(["keep", "save CA. over 4"]);
  });

  it("INV-S6: with no copy both devices started from, keeps both", () => {
    // Created, never heard, and changed elsewhere since. What was created is not known for sure.
    const p = puzzle(NEW, "C..");
    p.wait(0);
    p.put(answer("changedElsewhere"));
    expect(p.put(opened(2, "D.."))).toEqual([
      "keep",
      "save C.. over 2, keeping it",
    ]);
  });
});

describe("when the account will not take a save", () => {
  it("INV-S6: a puzzle deleted elsewhere keeps its copy here, and restoring it sends the rest", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    expect(p.put(answer("deleted"))).toEqual([]);
    expect(p.status()).toBe("deleted");
    p.type("CA.");
    expect(p.wait(AT_MOST_MS)).toEqual([]);
    expect(p.put({ type: "restore" })).toEqual(["restore"]);
    expect(p.put(answer("restored"))).toEqual(["open unless 3"]);
    expect(p.put(answer("unchanged"))).toEqual(["save C.. over 3"]);
    expect(p.put(saved(4))).toEqual(["keep", "save CA. over 4"]);
  });

  it("never makes a puzzle again that the account no longer has, whatever was asked", () => {
    const asks: ((p: ReturnType<typeof puzzle>) => void)[] = [
      (p) => void p.put({ type: "look" }),
      (p) => {
        p.type("C..");
        p.wait(QUIET_MS);
      },
      (p) => {
        p.put({ type: "look" });
        p.put(answer("deleted"));
        p.put({ type: "restore" });
      },
    ];
    for (const ask of asks) {
      const p = puzzle(at(3, BASE), "...");
      ask(p);
      expect(p.put(answer("gone"))).toEqual(["forget"]);
      expect(p.status()).toBe("gone");
      p.type("CA.");
      expect(p.wait(AT_MOST_MS)).toEqual([]);
      for (const type of ["now", "look", "restore"] as const)
        expect(p.put({ type })).toEqual([]);
    }
  });

  it("does not lose a press of Restore made while it was asking after the puzzle", () => {
    const p = puzzle(at(3, BASE), "...");
    p.put({ type: "look" });
    p.put(answer("deleted"));
    p.put({ type: "look" });
    expect(p.put({ type: "restore" })).toEqual([]);
    expect(p.put(answer("deleted"))).toEqual(["restore"]);
    p.put(answer("restored"));
    p.put(answer("unchanged"));
    expect(p.status()).toBe("saved");
    // It was for that time only.
    p.put({ type: "look" });
    expect(p.put(answer("deleted"))).toEqual([]);
  });

  it("notices when another device brings the puzzle back", () => {
    const p = puzzle(at(3, BASE), "...");
    p.put({ type: "look" });
    p.put(answer("deleted"));
    expect(p.put({ type: "look" })).toEqual(["open unless 3"]);
    p.put(answer("unchanged"));
    expect(p.status()).toBe("saved");
  });

  it("waits for a sign-in, then sends the same document", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    p.put(answer("notSignedIn"));
    expect(p.status()).toBe("notSignedIn");
    expect(p.wait(AT_MOST_MS)).toEqual([]);
    expect(p.put({ type: "now" })).toEqual(["save C.. over 3"]);
  });

  it("INV-S9: stops for a newer page, whatever is asked of it", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    p.put(answer("tooNew"));
    p.type("CA.");
    expect(p.put({ type: "now" })).toEqual([]);
    expect(p.put({ type: "look" })).toEqual([]);
    expect(p.status()).toBe("tooNew");
  });

  it("does not repeat a document that was refused, and tries the next one", () => {
    const p = puzzle(at(3, BASE), "C..");
    p.wait(0);
    p.put({
      type: "answered",
      answer: { status: "refused", reason: "tooLarge" },
    });
    expect(p.status()).toBe("refused");
    expect(p.due()).toBeNull();
    p.type("CA.");
    expect(p.wait(QUIET_MS)).toEqual(["keep", "save CA. over 3"]);
  });
});
