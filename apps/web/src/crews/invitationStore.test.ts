// When the invitations are asked for, and what an answer does before the server has heard it. Where
// each thing shows is vectors/crews/placement.json; this holds the store to passing it the truth.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EndedInvitation,
  Invitations,
  Place,
  WaitingInvitation,
} from "@crossy/protocol";
import type { Moment } from "../net/moments";
import {
  FAST_FOR_MS,
  FAST_MS,
  InvitationStore,
  SLOW_MS,
} from "./invitationStore";

const NOW = Date.parse("2026-12-22T20:00:00.000Z");
const row = (id: string, over: object = {}): WaitingInvitation =>
  ({
    invitationId: id,
    kind: "puzzle",
    askedAt: "2026-12-22T19:59:00.000Z",
    askedBy: { userId: "maya", name: "Maya", inCrew: true },
    crew: { crewId: `crew-${id}`, name: "Sunday crew", people: [] },
    fromGameId: null,
    wait: null,
    game: {
      gameId: `g-${id}`,
      title: "Second Breakfast",
      rows: 1,
      cols: 1,
      mask: ["."],
      here: null,
    },
    toast: true,
    ...over,
  }) as WaitingInvitation;
const ended = (id: string): EndedInvitation =>
  ({
    ...row(id),
    how: "solved",
    solve: { seconds: 60, by: [], others: 0 },
  }) as unknown as EndedInvitation;
const list = (over: Partial<Invitations> = {}): Invitations => ({
  waiting: [],
  passed: [],
  ended: [],
  notices: [],
  ...over,
});

let answer: Invitations;
let clock: number;
let tell: ((moment: Moment) => void) | null;
let paces: number[];
let left: ReadonlySet<string>;
const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
const api = {
  invitations: vi.fn(() => ok({ list: answer, tag: '"1"' })),
  joinInvitation: vi.fn(() => ok({ gameId: "g", role: "solver" as const })),
  mark: vi.fn(() => ok(true as const)),
  me: vi.fn(() => ok(true as const)),
};
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};
const marks = () => api.mark.mock.calls.map((call) => call.join(" "));
const make = () =>
  new InvitationStore({
    api: api as never,
    moments: (to, every) => {
      tell = to;
      paces.push(every);
      return () => (tell = null);
    },
    now: () => clock,
    left: () => left,
    lessMotion: () => false,
  });
const home = (over: Partial<Extract<Place, { at: "home" }>> = {}) =>
  vi.fn((): Place => ({ at: "home", top: true, sincePress: null, ...over }));
const drawn = (store: InvitationStore) =>
  (store.getSnapshot().placement?.band?.groups ?? []).flatMap((group) =>
    group.cards.map((card) => card.id),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  answer = list();
  left = new Set();
  clock = NOW;
  paces = [];
});
afterEach(() => vi.useRealTimers());

describe("when to ask", () => {
  it("asks at once, then every half minute, with the last answer's tag", async () => {
    const store = make();
    const stop = store.start();
    await flush();
    expect(paces).toEqual([SLOW_MS]);
    tell!("tick");
    expect(api.invitations.mock.calls).toEqual([[null], ['"1"']]);
    stop();
    expect(tell).toBeNull();
  });

  it("asks every ten seconds for the first three minutes of a finish", async () => {
    const store = make();
    store.start();
    store.stand(() => ({
      at: "finish",
      gameId: "g",
      crewId: null,
      completedAt: new Date(NOW).toISOString(),
    }));
    expect(paces).toEqual([SLOW_MS, FAST_MS]);
    clock += FAST_FOR_MS + 1;
    tell!("tick");
    expect(paces).toEqual([SLOW_MS, FAST_MS, SLOW_MS]);
  });
});

describe("home", () => {
  it("marks a card it draws as seen, once, so no toast follows on another page", async () => {
    answer = list({ waiting: [row("p1")] });
    const store = make();
    const leave = store.stand(home());
    store.start();
    await flush();
    expect(drawn(store)).toEqual(["p1"]);
    store.ask();
    await flush();
    expect(marks()).toEqual(["p1 aside"]);
    leave();
    expect(store.getSnapshot().placement?.toast).toBeNull();
    expect(store.getSnapshot().placement?.count).toBe(1);
  });

  it("holds a card back while the page is being used, and lets it in once the page is still", async () => {
    const at = { sincePress: 200 };
    const store = make();
    store.stand(() => ({ at: "home", top: true, ...at }));
    store.start();
    await flush();
    answer = list({ waiting: [row("p1")] });
    tell!("tick");
    await flush();
    expect(drawn(store)).toEqual([]);
    expect(store.getSnapshot().placement?.count).toBe(1);
    expect(marks()).toEqual([]);
    at.sincePress = 1200;
    vi.advanceTimersByTime(1000);
    expect(drawn(store)).toEqual(["p1"]);
  });

  it("keeps a card that said it was over after the list has let it go, until Done", async () => {
    answer = list({ ended: [ended("e1")] });
    const store = make();
    store.stand(home());
    store.start();
    await flush();
    expect(marks()).toEqual(["e1 told"]);
    answer = list();
    store.ask();
    await flush();
    expect(drawn(store)).toEqual(["e1"]);
    expect(store.getSnapshot().rows.get("e1")).toBeDefined();
    store.clear("e1");
    expect(drawn(store)).toEqual([]);
  });
});

describe("answers", () => {
  it("moves Not now below the rooms at once, and does not let an older answer put it back", async () => {
    answer = list({ waiting: [row("p1")] });
    const store = make();
    store.stand(home());
    store.start();
    await flush();
    // Asked before the press, answered after it.
    store.ask();
    const passing = store.pass("p1");
    expect(drawn(store)).toEqual([]);
    expect(store.getSnapshot().placement?.passed).toEqual(["p1"]);
    await Promise.resolve();
    expect(store.getSnapshot().placement?.passed).toEqual(["p1"]);
    await passing;
    expect(marks()).toContain("p1 passed");
  });

  it("brings a card back under the press that undid Not now", async () => {
    answer = list({ waiting: [row("p1")] });
    const store = make();
    store.stand(home({ sincePress: 0 }));
    store.start();
    await flush();
    void store.pass("p1");
    void store.undo("p1");
    expect(drawn(store)).toEqual(["p1"]);
    expect(marks()).toEqual(["p1 aside", "p1 passed", "p1 waiting"]);
  });

  it("asks again after every answer, and the server has the last word", async () => {
    answer = list({ waiting: [row("p1")] });
    const store = make();
    store.stand(home());
    store.start();
    await flush();
    api.mark.mockImplementationOnce(
      () => Promise.resolve({ ok: false, why: "offline" }) as never,
    );
    await store.pass("p1");
    await flush();
    expect(drawn(store)).toEqual(["p1"]);
  });

  it("a notice's answer that did not go through is read again from the start", async () => {
    const store = make();
    store.stand(home());
    store.start();
    await flush();
    api.me.mockImplementationOnce(
      () => Promise.resolve({ ok: false, why: "offline" }) as never,
    );
    await store.answerNotice(
      { kind: "quiet", crew: { crewId: "c1", name: null, people: [] } },
      true,
    );
    // With the tag it had, the server would say that nothing has changed.
    expect(api.invitations).toHaveBeenLastCalledWith(null);
  });

  it("puts every invitation aside that the toast stood for", async () => {
    answer = list({ waiting: [row("p1"), row("p2")] });
    const store = make();
    store.start();
    await flush();
    const { toast } = store.getSnapshot().placement!;
    expect(toast).toEqual({ several: 2, ids: ["p1", "p2"] });
    store.putAside(["p1", "p2"]);
    expect(store.getSnapshot().placement?.toast).toBeNull();
    expect(marks()).toEqual(["p1 aside", "p2 aside"]);
  });

  it("says nothing of a crew the reader has just left, and brings all of it back after Undo", async () => {
    answer = list({ waiting: [row("p1"), row("p2")] });
    const store = make();
    store.stand(home());
    store.start();
    await flush();
    left = new Set([answer.waiting[0]!.crew.crewId]);
    store.settle();
    expect(drawn(store)).toEqual(["p2"]);
    expect(store.getSnapshot().placement?.count).toBe(1);
    left = new Set();
    store.settle();
    expect(store.getSnapshot().list?.waiting).toHaveLength(2);
    expect(store.getSnapshot().placement?.count).toBe(2);
  });
});
