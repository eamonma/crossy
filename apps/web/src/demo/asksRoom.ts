// A room to ask in, for the lab behind `?demo=asks` (AsksLab.tsx). It stands in for the two services on
// this page alone: the real GameStore is fed the frames a session would send, and the asks routes are
// answered by the rules the API keeps (packages/protocol/src/asks). Two tabs of one browser are two people
// in one room: what each does reaches the other over a channel, and what is asked and written is kept in
// this browser's storage until the lab is opened with `fresh=1`. Fixture only, no real game data.
import {
  askDismissed,
  askGone,
  askJoin,
  askListed,
  askOutcome,
  askWasFilled,
  isFilledIn,
  readAskRequest,
  readMuteAsks,
  readEndAsks,
  wireColorForSlot,
} from "@crossy/protocol";
import type {
  Board as WireBoard,
  Cell,
  ClientMessage,
  ClueRef,
  Crew,
  Participant,
  ServerMessage,
} from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import type { Clue, Puzzle } from "../domain/types";
import { photo } from "./aroundRoom";
import { flareRoom } from "./flareRoom";
import { HARD_NAMES } from "./hardNames";

export const ASKS_GAME = "asks-lab";
const KEPT = "crossy:asks-lab";
const STARTED = new Date(Date.now() - 12 * 60_000).toISOString();

interface Person {
  readonly userId: string;
  readonly name: string;
  readonly slot: number;
  readonly here: boolean;
  readonly photo?: number;
  readonly role?: "host" | "spectator";
}

/** In the order they joined. */
const ROOM: readonly Person[] = [
  { userId: "greg", name: "Greg Olsen", slot: 4, here: true, role: "host" },
  { userId: "leon", name: "Leon Okafor", slot: 5, here: false },
  { userId: "mara", name: "Mara Lindqvist", slot: 0, here: true },
  { userId: "ana", name: "Ana Beltrán", slot: 3, here: false, photo: 2 },
  { userId: "theo", name: "Theo Adeyemi", slot: 2, here: true, photo: 1 },
  {
    userId: "bart",
    name: "Bartholomew Featherstonehaugh",
    slot: 10,
    here: false,
    role: "spectator",
  },
];
/** Of the reader's crews, and not in the room. */
const ELSEWHERE: readonly Person[] = [
  { userId: "priya", name: "Priya Raghunathan", slot: 1, here: false },
  { userId: "wen", name: "Wen Zhao", slot: 6, here: false, photo: 3 },
  { userId: "tomasz", name: "Tomasz Zieliński", slot: 8, here: false },
  { userId: "noor", name: "Noor Haddad", slot: 9, here: false },
];

export interface AsksOptions {
  readonly as: string;
  /** Everybody, nobody or only those who are here, but for the reader. */
  readonly people: "all" | "here" | "none" | "crowd";
  readonly crews: boolean;
  readonly hardNames: boolean;
  readonly role: "solver" | "spectator" | null;
  /** The code every ask is refused with. */
  readonly refuse: string | null;
  /** Who has asked the reader in another room as well. */
  readonly also: string | null;
  /** A crew's invitation waits too, until it is put aside. */
  readonly invite: boolean;
}

interface KeptAsk extends ClueRef {
  readonly by: string;
  readonly to: string;
  readonly at: string;
  readonly wasFilled: boolean;
}
interface Kept {
  letters: Record<string, string | null>;
  asks: KeptAsk[];
  muted: string[];
}

export interface AsksRoom {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly selfId: string;
  readonly selfName: string;
  /** Whether the reader has a seat in the room, and not only a crew with whoever asks. */
  readonly isMember: boolean;
  /** The puzzle's pattern. */
  readonly mask: readonly string[];
  /** The routes this room answers. Null for one it has none of. */
  answer(
    method: string,
    path: string,
    body: unknown,
  ): Promise<Response> | Response | null;
  /** Somebody asks the reader about a clue: `ask("greg", "36D")`. */
  ask(by: string, tag: string): void;
  /** Somebody calls the room to a clue. */
  call(by: string, tag: string): void;
  /** Write a clue's letters, or clear one of its squares. */
  fill(tag: string): void;
  clear(tag: string): void;
  /** Somebody comes or goes. */
  here(userId: string, here: boolean): void;
  readonly sent: readonly ClientMessage[];
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export function asksRoom(o: AsksOptions): AsksRoom {
  const base = flareRoom(18);
  const { puzzle } = base;
  const words = [...puzzle.acrossClues, ...puzzle.downClues];
  const everybody = [...ROOM, ...ELSEWHERE].map((p, i) =>
    o.hardNames ? { ...p, name: HARD_NAMES[i % HARD_NAMES.length]! } : p,
  );
  const known = (id: string): Person =>
    everybody.find((p) => p.userId === id) ?? everybody[0]!;
  const self = known(o.as);
  const crowd: Person[] =
    o.people === "crowd"
      ? Array.from({ length: 14 }, (_, i) => ({
          ...known(everybody[i % everybody.length]!.userId),
          userId: `crowd-${i}`,
          slot: (i * 5) % 12,
          here: i % 3 === 0,
        }))
      : [];
  const seated = [
    ...everybody.slice(0, ROOM.length),
    ...(ROOM.some((p) => p.userId === self.userId) ? [] : [self]),
    ...crowd,
  ].filter(
    (p) =>
      p.userId === self.userId ||
      o.people === "all" ||
      o.people === "crowd" ||
      (o.people === "here" && p.here),
  );
  const image = (p: Person): string | null =>
    p.photo === undefined ? null : photo(p.photo);
  const participant = (p: Person, connected: boolean): Participant => ({
    userId: p.userId,
    displayName: p.name,
    avatarUrl: image(p),
    color: wireColorForSlot(p.userId, p.slot),
    role:
      p.userId === self.userId && o.role !== null
        ? o.role
        : (p.role ?? "solver"),
    connected,
  });
  const role =
    o.role ?? (self.role === "spectator" ? "solver" : (self.role ?? "solver"));

  const read = (): Kept => {
    try {
      const kept = JSON.parse(localStorage.getItem(KEPT) ?? "") as Kept;
      return { letters: kept.letters, asks: kept.asks, muted: kept.muted };
    } catch {
      return { letters: {}, asks: [], muted: [] };
    }
  };
  const keep = (change: (kept: Kept) => void): void => {
    const kept = read();
    change(kept);
    localStorage.setItem(KEPT, JSON.stringify(kept));
  };
  const cells = (): Cell[] => {
    const { letters } = read();
    return Array.from({ length: puzzle.cols * puzzle.rows }, (_, cell) => {
      const v =
        String(cell) in letters ? letters[cell]! : base.store.renderValue(cell);
      return { v, by: v === null ? null : "mara" };
    });
  };
  const wordOf = (clue: ClueRef): Clue | undefined =>
    words.find(
      (w) => w.number === clue.number && w.direction === clue.direction,
    );
  const isFilled = (clue: Clue): boolean => {
    const now = cells();
    return isFilledIn(clue.cells.map((cell) => now[cell]!.v !== null));
  };
  const tagged = (tag: string): Clue | undefined =>
    wordOf({
      number: Number(tag.slice(0, -1)),
      direction: tag.endsWith("A") ? "across" : "down",
    });

  // Each tab's own session: the frames of the others arrive over the channel.
  const channel = new BroadcastChannel(KEPT);
  const sent: ClientMessage[] = [];
  let seq = 1;
  const tell = (to: string | null, frame: object): void =>
    channel.postMessage({ from: self.userId, to, frame });
  const receive = (frame: object): void =>
    store.receive(
      ("seq" in frame ? { ...frame, seq: ++seq } : frame) as ServerMessage,
    );
  const write = (cell: number, value: string | null, id: string): void => {
    keep((kept) => {
      kept.letters[cell] = value;
    });
    const frame = {
      type: "cellSet",
      seq: 0,
      cell,
      value,
      by: self.userId,
      commandId: id,
      at: new Date().toISOString(),
    };
    tell(null, frame);
    setTimeout(() => receive(frame), 40);
  };
  const store = new GameStore({
    transport: {
      send: (m) => {
        sent.push(m);
        if (m.type === "placeLetter") write(m.cell, m.value, m.commandId);
        if (m.type === "clearCell") write(m.cell, null, m.commandId);
        if (m.type === "flare" || m.type === "moveCursor")
          tell(null, {
            type: m.type === "flare" ? "flare" : "cursor",
            userId: self.userId,
            cell: m.cell,
            direction: m.direction,
          });
      },
    },
  });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: self.userId, role },
    board: {
      seq: 1,
      status: "ongoing",
      firstFillAt: STARTED,
      completedAt: null,
      abandonedAt: null,
      cells: cells(),
      checkedWrongCells: [],
      checkCount: 0,
      participants: seated.map((p) =>
        participant(p, p.here || p.userId === self.userId),
      ),
      cursors: [],
      recentCommandIds: [],
      stats: null,
    } as WireBoard,
  });
  const arrive = (userId: string, here: boolean): void => {
    const p = known(userId);
    receive(
      here
        ? { type: "playerConnected", ...participant(p, true) }
        : { type: "playerDisconnected", userId },
    );
  };
  channel.onmessage = (e: MessageEvent) => {
    const { from, to, frame } = e.data as {
      from: string;
      to: string | null;
      frame: { type: string; here?: boolean };
    };
    if (from === self.userId || (to !== null && to !== self.userId)) return;
    if (frame.type !== "here") return receive(frame);
    arrive(from, frame.here === true);
  };
  tell(null, { type: "here", here: true });
  const leave = (): void => tell(null, { type: "here", here: false });
  window.addEventListener("pagehide", leave);

  const asker = (id: string) => {
    const p = known(id);
    return {
      userId: id,
      name: p.name,
      avatarUrl: image(p),
      slot: p.slot,
    };
  };
  const inRoom = (id: string): boolean => seated.some((p) => p.userId === id);
  const waiting = () =>
    read()
      .asks.filter((a) => {
        const clue = wordOf(a);
        return (
          a.to === self.userId &&
          clue !== undefined &&
          askListed(
            {
              askerIn: true,
              over: false,
              inRoom: true,
              sharesCrew: true,
              barred: false,
            },
            { filled: isFilled(clue), wasFilled: a.wasFilled },
          )
        );
      })
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .map((a) => ({
        clue: {
          number: a.number,
          direction: a.direction,
          text: wordOf(a)?.text ?? "",
        },
        by: asker(a.by),
        askedAt: a.at,
        wasFilled: a.wasFilled,
      }));
  const put = (
    by: string,
    to: string,
    clue: ClueRef,
    wasFilled: boolean,
  ): void => {
    const at = new Date().toISOString();
    keep((kept) => {
      kept.asks = kept.asks.filter(
        (a) =>
          !(
            a.by === by &&
            a.to === to &&
            a.number === clue.number &&
            a.direction === clue.direction
          ),
      );
      kept.asks.push({
        by,
        to,
        number: clue.number,
        direction: clue.direction,
        at,
        wasFilled,
      });
    });
    const frame = { type: "asked", by, clue, askedAt: at, wasFilled };
    if (to === self.userId) receive(frame);
    else tell(to, frame);
  };
  const crews = (): Crew[] => {
    const seat = (p: Person) => ({
      userId: p.userId,
      name: p.name,
      avatarUrl: image(p),
      slot: p.slot,
      joinedAt: STARTED,
      asked: false,
    });
    const crew = (crewId: string, people: readonly Person[]): Crew => ({
      crewId,
      name: null,
      madeBy: self.userId,
      canRemove: self.userId,
      people: people.map(seat),
      you: { invitations: "on", asked: [] },
      on: [],
      making: [],
      lastSolvedAt: null,
    });
    const [priya, wen, tomasz, noor] = ELSEWHERE.map((p) => known(p.userId));
    return [
      crew("lab-1", [self, known("leon"), priya!, wen!]),
      crew("lab-2", [self, wen!, tomasz!, noor!]),
    ];
  };
  const mask = Array.from({ length: puzzle.rows }, (_, r) =>
    Array.from({ length: puzzle.cols }, (_, c) =>
      puzzle.blocks.has(r * puzzle.cols + c) ? "#" : ".",
    ).join(""),
  );
  let toasts = true;
  const invitation = () => ({
    invitationId: "lab-invitation",
    kind: "puzzle",
    askedAt: STARTED,
    toast: toasts,
    fromGameId: null,
    askedBy: { userId: "wen", name: known("wen").name, inCrew: true },
    crew: { crewId: "lab-1", name: null, people: crews()[0]!.people },
    game: {
      gameId: "lab-invited",
      title: "Friday five",
      rows: puzzle.rows,
      cols: puzzle.cols,
      mask,
      here: ["wen"],
    },
    wait: null,
  });
  const isMember = ROOM.some((p) => p.userId === self.userId);
  const muted = (): boolean => read().muted.includes(self.userId);

  return {
    store,
    puzzle,
    selfId: self.userId,
    selfName: self.name,
    isMember,
    mask,
    sent,
    answer(method, path, body) {
      if (path === "/crews") return json({ crews: o.crews ? crews() : [] });
      if (path === "/crews/lab-1")
        return json({
          crew: crews()[0],
          link: "https://crossy.party/c/lab",
          games: [],
          nextBefore: null,
        });
      if (path === "/invitations")
        return json({
          waiting: o.invite ? [invitation()] : [],
          passed: [],
          ended: [],
          notices: [],
        });
      if (path === "/invitations/lab-invitation") {
        toasts = false;
        return new Response(null, { status: 204 });
      }
      if (path === "/asks") {
        const asks = waiting();
        const also =
          o.also === null
            ? []
            : [
                {
                  gameId: "lab-other",
                  name: null,
                  title: "Slow Burn",
                  rows: puzzle.rows,
                  cols: puzzle.cols,
                  mask,
                  inRoom: true,
                  muted: false,
                  asks: [
                    {
                      clue: {
                        number: 4,
                        direction: "across",
                        text: "Letters at the end of a list",
                      },
                      by: asker(o.also),
                      askedAt: STARTED,
                      wasFilled: false,
                    },
                  ],
                },
              ];
        return json({
          rooms:
            asks.length === 0
              ? also
              : [
                  ...also,
                  {
                    gameId: ASKS_GAME,
                    name: null,
                    title: "Second Breakfast",
                    rows: puzzle.rows,
                    cols: puzzle.cols,
                    mask,
                    inRoom: isMember,
                    muted: muted(),
                    asks,
                  },
                ],
        });
      }
      if (path === `/games/${ASKS_GAME}/asks/join`) {
        const how = askJoin({
          inRoom: isMember,
          barred: false,
          asked: read().asks.some((a) => a.to === self.userId),
        });
        return how === "ended"
          ? json({ error: "ASK_ENDED", message: "" }, 409)
          : json({ gameId: ASKS_GAME, role: "solver" });
      }
      const end = /^\/games\/asks-lab\/asks\/(visited|dismissed)$/.exec(
        path,
      )?.[1];
      if (end !== undefined) {
        const to = readEndAsks(body);
        if (to === null) return json({ error: "VALIDATION" }, 400);
        keep((kept) => {
          kept.asks = kept.asks.filter((a) => {
            if (
              a.to !== self.userId ||
              a.number !== to.clue.number ||
              a.direction !== to.clue.direction
            )
              return true;
            const ask = { wasFilled: a.wasFilled, askedAt: a.at };
            return end === "visited"
              ? !askGone(ask, to.askedAt)
              : !askDismissed(ask, to.askedAt);
          });
        });
        return new Response(null, { status: 204 });
      }
      if (path !== `/games/${ASKS_GAME}/asks`) return null;
      if (method === "GET") return json({ muted: muted(), asks: waiting() });
      if (method === "PATCH") {
        const to = readMuteAsks(body)?.notifications === "muted";
        keep((kept) => {
          kept.muted = kept.muted.filter((id) => id !== self.userId);
          if (to) kept.muted.push(self.userId);
        });
        return new Response(null, { status: 204 });
      }
      const request = readAskRequest(body);
      if (request === null) return json({ error: "VALIDATION" }, 400);
      if (o.refuse !== null)
        return json(
          { error: o.refuse, message: "" },
          o.refuse === "RATE_LIMITED" ? 429 : 409,
        );
      const last = read()
        .asks.filter((a) => a.by === self.userId && a.to === request.userId)
        .map((a) => Date.parse(a.at));
      if (Date.now() - Math.max(0, ...last) < 60_000)
        return json({ error: "RATE_LIMITED", message: "" }, 429);
      const clue = wordOf(request.clue);
      const outcome = askOutcome({
        role,
        how: null,
        clue: clue === undefined ? null : isFilled(clue) ? "filled" : "open",
        self: request.userId === self.userId,
        person: {
          inRoom: inRoom(request.userId),
          sharesCrew: ELSEWHERE.some((p) => p.userId === request.userId),
          barred: false,
        },
      });
      if ("error" in outcome)
        return json({ error: outcome.error, message: "" }, 409);
      put(
        self.userId,
        request.userId,
        request.clue,
        askWasFilled(
          request.filled ?? null,
          clue !== undefined && isFilled(clue),
        ),
      );
      return new Promise((then) =>
        setTimeout(() => then(new Response(null, { status: 204 })), 90),
      );
    },
    ask(by, tag) {
      const clue = tagged(tag);
      if (clue !== undefined)
        put(
          by,
          self.userId,
          { number: clue.number, direction: clue.direction },
          isFilled(clue),
        );
    },
    call(by, tag) {
      const clue = tagged(tag);
      if (clue !== undefined)
        receive({
          type: "flare",
          userId: by,
          cell: clue.cells[0]!,
          direction: clue.direction,
        });
    },
    fill(tag) {
      for (const cell of tagged(tag)?.cells ?? [])
        if (cells()[cell]!.v === null) write(cell, "E", `lab-${cell}`);
    },
    clear(tag) {
      const cell = tagged(tag)?.cells[0];
      if (cell !== undefined) write(cell, null, `lab-${cell}`);
    },
    here: arrive,
  };
}
export const forgetAsksRoom = (): void => localStorage.removeItem(KEPT);
