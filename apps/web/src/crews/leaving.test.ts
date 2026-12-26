// @vitest-environment happy-dom
// When the server hears that somebody left a crew: once the time to undo it has passed, or at once when
// this page may not be here to say so later.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { Leavings, UNDO_MS } from "./leaving";
import type { Line } from "./leaving";

const LINK = "https://crossy.party/crew/Zk3_9-abcdefghijklmnop";
let shown: Map<string, Line>;
let said: string[];
let leavings: Leavings;
let identity: Identity;
let sent: string[];
let answers: Record<string, () => Promise<{ ok: boolean }>>;
let visible: DocumentVisibilityState;

beforeEach(() => {
  vi.useFakeTimers();
  shown = new Map();
  said = [];
  sent = [];
  answers = {};
  visible = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visible,
  );
  identity = createMockIdentity({
    initialSession: {
      userId: "maya",
      displayName: "Maya",
      isAnonymous: false,
      avatarUrl: null,
    },
  });
  leavings = new Leavings({
    show: (id, line) => void shown.set(id, line),
    hide: (id) => void shown.delete(id),
    stayed: (crew) => void said.push(`stayed ${crew}`),
    failed: (crew) => void said.push(`failed ${crew}`),
  });
});
afterEach(() => {
  leavings.forgetAll();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const leave = (crewId: string, onFailed = vi.fn()) => {
  leavings.leave({
    crewId,
    called: crewId.toUpperCase(),
    link: `${LINK}${crewId}`,
    identity,
    send: () => {
      sent.push(crewId);
      return answers[crewId]?.() ?? Promise.resolve({ ok: true });
    },
    onFailed,
  });
  return onFailed;
};
const line = (crew: string): Line =>
  [...shown.values()].find((one) => one.crew === crew)!;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const hide = (): void => {
  visible = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("leaving a crew", () => {
  it("hides the crew at once, and tells the server after eight seconds", async () => {
    leave("a");
    expect([...leavings.hidden()]).toEqual(["a"]);
    await pass(UNDO_MS - 1);
    expect(sent).toEqual([]);
    expect(line("A")).toBeDefined();
    await pass(1);
    expect(UNDO_MS).toBe(8000);
    expect(sent).toEqual(["a"]);
    expect(shown.size).toBe(0);
    // A list read before may still hold it.
    expect([...leavings.hidden()]).toEqual(["a"]);
  });

  it("Undo sends nothing, ever", async () => {
    leave("a");
    line("A").onUndo();
    expect(leavings.hidden().size).toBe(0);
    expect(shown.size).toBe(0);
    expect(said).toEqual(["stayed A"]);
    await pass(UNDO_MS * 2);
    hide();
    expect(sent).toEqual([]);
  });

  it("waits for as long as the line is held, and then for eight seconds more", async () => {
    leave("a");
    await pass(UNDO_MS - 10);
    line("A").onHold(true);
    await pass(UNDO_MS * 10);
    expect(sent).toEqual([]);
    line("A").onHold(false);
    await pass(UNDO_MS - 1);
    expect(sent).toEqual([]);
    await pass(1);
    expect(sent).toEqual(["a"]);
  });

  it("a line swiped away leaves nothing to undo", async () => {
    leave("a");
    line("A").onAway();
    expect(sent).toEqual(["a"]);
  });

  it("two crews, one after the other, both go, each in its own time", async () => {
    leave("a");
    await pass(3000);
    leave("b");
    expect(shown.size).toBe(2);
    await pass(5000);
    expect(sent).toEqual(["a"]);
    await pass(3000);
    expect(sent).toEqual(["a", "b"]);
  });

  it("sends at once, and once, when the page is hidden or closed", async () => {
    leave("a");
    leave("b");
    hide();
    expect(sent).toEqual(["a", "b"]);
    window.dispatchEvent(new Event("pagehide"));
    await pass(UNDO_MS);
    expect(sent).toEqual(["a", "b"]);
    visible = "visible";
    leave("c");
    window.dispatchEvent(new Event("pagehide"));
    expect(sent).toEqual(["a", "b", "c"]);
  });

  it("sends at once on signing out, and hides nothing from whoever signs in next", async () => {
    answers["a"] = () => Promise.resolve({ ok: false });
    leave("a");
    await identity.signOut();
    expect(sent).toEqual(["a"]);
    expect(leavings.hidden().size).toBe(0);
    await pass(0);
    expect(said).toEqual([]);
  });

  it("sendNow resolves once the server has answered for every crew", async () => {
    let answer: (it: { ok: boolean }) => void = () => {};
    answers["a"] = () => new Promise((done) => (answer = done));
    leave("a");
    hide();
    let done = false;
    void leavings.sendNow().then(() => (done = true));
    await pass(10);
    expect(done).toBe(false);
    answer({ ok: true });
    await pass(0);
    expect(done).toBe(true);
    expect(sent).toEqual(["a"]);
  });

  it("a refusal brings the crew back, with a sentence", async () => {
    answers["a"] = () => Promise.reject(new Error("offline"));
    const failed = leave("a");
    await pass(UNDO_MS);
    expect(leavings.hidden().size).toBe(0);
    expect(said).toEqual(["failed A"]);
    expect(failed).toHaveBeenCalledOnce();
    // And it can be left again.
    delete answers["a"];
    leave("a");
    await pass(UNDO_MS);
    expect(sent).toEqual(["a", "a"]);
  });

  it("the crew's page and its link are Undo, and nothing else's are", () => {
    leave("a");
    leave("b");
    leavings.undoLink("nothing");
    leavings.undo("c");
    expect(leavings.hidden().size).toBe(2);
    leavings.undo("a");
    leavings.undoLink(`${LINK}b`.split("/").at(-1)!);
    expect(leavings.hidden().size).toBe(0);
    expect(shown.size).toBe(0);
    // The page itself says it.
    expect(said).toEqual([]);
  });

  it("a crew joined again elsewhere shows once a list read since has it", async () => {
    leave("a");
    const before = leavings.gone();
    await pass(UNDO_MS);
    leavings.readSince(before);
    expect([...leavings.hidden()]).toEqual(["a"]);
    leavings.readSince(leavings.gone());
    expect(leavings.hidden().size).toBe(0);
  });
});
