// @vitest-environment happy-dom
// When the invitations are asked for, and what an answer does before the server has heard it. Where
// each thing shows is vectors/crews/placement.json; this holds the store to passing it the truth.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AskedRoom,
  EndedInvitation,
  Invitations,
  Place,
  WaitingInvitation,
} from "@crossy/protocol";
import type { Moment } from "../net/moments";
import type { AsksApi } from "../asks/api";
import { askBy, roomOf } from "../asks/fixture";
import { Dismissals } from "../asks/dismissals";
import { latestOfEach } from "../asks/marks";
import { askId } from "../asks/waiting";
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
      filled: null,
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
let rooms: readonly AskedRoom[];
let hidden: boolean;
let tellHidden: (() => void) | null;
let mayRead: boolean;
let full: boolean;
let quiet: ReadonlySet<string>;
let couldAsk: boolean;
let seen: Set<string>;
let sawElsewhere: (() => void) | null;
let crews: boolean;
let dismissals: Dismissals;
const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
const api = {
  invitations: vi.fn(() => ok({ list: answer, tag: '"1"' })),
  joinInvitation: vi.fn(() => ok({ gameId: "g", role: "solver" as const })),
  mark: vi.fn(() => ok(true as const)),
  me: vi.fn(() => ok(true as const)),
};
const asks = {
  all: vi.fn<AsksApi["all"]>(() => ok({ asks: { rooms }, tag: '"a"' })),
  mute: vi.fn<AsksApi["mute"]>(() => ok(true as const)),
};
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};
const marks = () => api.mark.mock.calls.map((call) => call.join(" "));
const make = () =>
  new InvitationStore({
    api: () => (crews ? (api as never) : null),
    asks: asks as never,
    seen: {
      has: (id) => seen.has(id),
      add: (ids) => ids.forEach((id) => seen.add(id)),
      subscribe: (to) => {
        sawElsewhere = to;
        return () => (sawElsewhere = null);
      },
    },
    dismissals,
    quiet: (room) => room.muted || quiet.has(room.gameId),
    hidden: () => hidden,
    hiddenMoments: (to) => {
      tellHidden = to;
      return () => (tellHidden = null);
    },
    tabs: { read: vi.fn(), mayRead: () => mayRead },
    mayAskHidden: () => full,
    couldAsk: () => couldAsk,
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
  rooms = [];
  hidden = false;
  mayRead = true;
  full = true;
  couldAsk = true;
  crews = true;
  dismissals = new Dismissals({ show: () => {}, hide: () => {} });
  quiet = new Set();
  seen = new Set();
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

describe("A24 somebody asked, anywhere on the site", () => {
  const greg = askBy("greg", 36, "down");
  const ana = askBy("ana", 4, "across");
  const asked = (store: InvitationStore) =>
    store.getSnapshot().asks.toast?.map((room) => room.gameId) ?? null;
  const invited = (store: InvitationStore) =>
    store.getSnapshot().placement?.toast ?? null;
  const started = async () => {
    const store = make();
    store.start();
    await flush();
    return store;
  };

  it("A24: is read at the same moments as invitations, with a tag of its own", async () => {
    await started();
    tell!("tick");
    expect(asks.all.mock.calls).toEqual([[null], ['"a"']]);
    expect(api.invitations).toHaveBeenCalledTimes(2);
  });

  it("A24: an account without crews is told all the same, and asks for no invitations", async () => {
    crews = false;
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    expect(asked(store)).toEqual(["g1"]);
    expect(api.invitations).not.toHaveBeenCalled();
  });

  it("A24: on an ordinary page one message stands, over a board none, and at home none", async () => {
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    expect(asked(store)).toEqual(["g1"]);
    store.on("board", null);
    expect(asked(store)).toBeNull();
    expect(store.getSnapshot().asks.count).toBe(1);
    store.on("elsewhere", null);
    expect(asked(store)).toEqual(["g1"]);
    const leave = store.stand(home());
    expect(asked(store)).toBeNull();
    leave();
    expect(asked(store)).toEqual(["g1"]);
  });

  it("A24: the room that is open is not counted, and what it shows is seen", async () => {
    rooms = [roomOf("g1", [greg]), roomOf("g2", [ana])];
    const store = await started();
    store.on("board", "g1");
    expect(store.getSnapshot().asks.count).toBe(1);
    const leave = store.onScreen([roomOf("g1", [greg])]);
    leave();
    store.on("elsewhere", null);
    expect(asked(store)).toEqual(["g2"]);
  });

  it("A21: a muted room is quiet: no message, no count and nothing for the tab", async () => {
    rooms = [roomOf("g1", [greg], { muted: true }), roomOf("g2", [ana])];
    quiet = new Set(["g2"]);
    const store = await started();
    expect(asked(store)).toBeNull();
    expect(store.getSnapshot().asks.count).toBe(0);
    expect(store.getSnapshot().unseen).toBe(false);
    // Home has its cards.
    expect(store.getSnapshot().asks.rooms).toHaveLength(2);
  });

  it("A24: put away once is put away, and asking again says so again", async () => {
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    store.putAsksAside(store.getSnapshot().asks.toast!);
    expect(asked(store)).toBeNull();
    store.ask();
    await flush();
    expect(asked(store)).toBeNull();
    // After a reload.
    expect(asked(await started())).toBeNull();
    const again = askBy("greg", 36, "down", "2026-12-28T09:00:00.000Z");
    rooms = [roomOf("g1", [again, ana])];
    store.ask();
    await flush();
    expect(store.getSnapshot().asks.toast?.[0]?.asks).toEqual([again, ana]);
  });

  it("A24: seen in another tab goes from this one", async () => {
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    seen.add(askId("g1", greg));
    sawElsewhere!();
    expect(asked(store)).toBeNull();
    expect(store.getSnapshot().unseen).toBe(false);
  });

  it("A24: takes turns with an invitation: whichever stands stays until it is put away", async () => {
    answer = list({ waiting: [row("p1")] });
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    expect(invited(store)).toEqual({ id: "p1" });
    expect(asked(store)).toBeNull();
    store.putAside(["p1"]);
    expect(asked(store)).toEqual(["g1"]);
    answer = list({ waiting: [row("p2"), row("p1", { toast: false })] });
    store.ask();
    await flush();
    expect(asked(store)).toEqual(["g1"]);
    expect(invited(store)).toBeNull();
    store.putAsksAside(store.getSnapshot().asks.toast!);
    expect(invited(store)).toEqual({ id: "p2" });
  });

  it("A26: a dismissed clue is in no message, no count and no title, and Undo brings all of it back", async () => {
    rooms = [roomOf("g1", [greg, ana]), roomOf("g2", [ana])];
    const store = await started();
    let undo = () => {};
    dismissals = new Dismissals({
      show: (_, line) => (undo = line.onUndo),
      hide: () => {},
    });
    const again = await started();
    store.putAsksAside([roomOf("g2", [ana])]);
    again.settle();
    const dismiss = (asks: readonly (typeof greg)[]) =>
      dismissals.dismiss({
        gameId: "g1",
        clues: latestOfEach(asks),
        send: () => Promise.resolve({ ok: true }),
      });
    dismiss([ana]);
    expect(again.getSnapshot().asks.toast?.[0]?.asks).toEqual([greg]);
    dismiss([greg]);
    expect(asked(again)).toBeNull();
    expect(again.getSnapshot().asks.count).toBe(1);
    expect(again.getSnapshot().unseen).toBe(false);
    undo();
    expect(again.getSnapshot().asks.toast?.[0]?.asks).toEqual([greg]);
    expect(again.getSnapshot().asks.count).toBe(2);
  });

  it("A21: muting a room is said at once, and taken back when it did not go through", async () => {
    rooms = [roomOf("g1", [greg])];
    const store = await started();
    void store.muteRoom("g1", true);
    expect(asked(store)).toBeNull();
    asks.mute.mockImplementationOnce(
      () => Promise.resolve({ ok: false, why: "offline" }) as never,
    );
    await flush();
    await store.muteRoom("g1", false);
    expect(store.getSnapshot().asks.rooms?.[0]?.muted).toBe(true);
  });
});

describe("A24 while the tab is hidden", () => {
  const greg = askBy("greg", 36, "down");
  const hide = async () => {
    const store = make();
    store.start();
    await flush();
    vi.clearAllMocks();
    hidden = true;
    return store;
  };

  it("A24: reads both, and what comes is not seen until somebody looks", async () => {
    const store = await hide();
    store.onScreen([]);
    rooms = [roomOf("g1", [greg])];
    tellHidden!();
    await flush();
    expect(asks.all).toHaveBeenCalledTimes(1);
    expect(api.invitations).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().unseen).toBe(true);
  });

  it("A24: an ask in the open room is unseen while hidden, and seen on looking", async () => {
    const store = await hide();
    store.on("board", "g1");
    store.onScreen([roomOf("g1", [greg])]);
    expect(store.getSnapshot().unseen).toBe(true);
    hidden = false;
    store.settle();
    expect(store.getSnapshot().unseen).toBe(false);
    expect(seen.has(askId("g1", greg))).toBe(true);
  });

  it("A24: a card that home draws while hidden is marked once somebody looks", async () => {
    const store = await hide();
    store.stand(home());
    answer = list({ waiting: [row("p1")] });
    tellHidden!();
    await flush();
    expect(drawn(store)).toEqual(["p1"]);
    expect(marks()).toEqual([]);
    expect(store.getSnapshot().unseen).toBe(true);
    hidden = false;
    store.settle();
    expect(marks()).toEqual(["p1 aside"]);
    expect(store.getSnapshot().unseen).toBe(false);
  });

  it("A24: nothing for a guest, nor while another tab reads", async () => {
    await hide();
    full = false;
    tellHidden!();
    full = true;
    mayRead = false;
    tellHidden!();
    expect(asks.all).not.toHaveBeenCalled();
    expect(api.invitations).not.toHaveBeenCalled();
  });

  it("A24: no asks while muted rooms are all that could answer", async () => {
    await hide();
    couldAsk = false;
    tellHidden!();
    expect(asks.all).not.toHaveBeenCalled();
    expect(api.invitations).toHaveBeenCalledTimes(1);
  });
});
