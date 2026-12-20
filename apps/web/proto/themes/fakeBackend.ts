// A pretend server for the theme swatches prototype: GET /games, /puzzles, /me and the game view
// answered in the page, and a session socket that plays a room mid-solve. Demo data only (the
// endgame lab's invented 15 by 15 and its prose), never real game data. The real client runs
// unchanged on top: the same fetch and WebSocket calls it makes against a live server.
import { PROTOCOL_VERSION } from "@crossy/protocol";
import type { Mask } from "@crossy/protocol";
import { endgameFixture } from "../../src/demo/endgameFixtures";
import { withProse } from "../../src/demo/endgameProse";
import type { Puzzle } from "../../src/domain/types";

export const API = "http://proto.crossy.test/api";
const WS = "ws://proto.crossy.test/ws";
export const ROOM = "7f3c2a10-5e4b-4c9d-8a21-0b6e9d4c3f58";

// Wire colours whose value is the roster slot, so each person lands on a chosen identity colour
// (ui/identityRoster.ts buckets a wire colour modulo twelve).
const wire = (slot: number): string =>
  `#0000${slot.toString(16).padStart(2, "0")}`;

export const SELF = "proto-self";
const PEOPLE = [
  {
    userId: SELF,
    name: "Marguerite Castellanos-Whitfield",
    slot: 5,
    role: "host" as const,
  },
  {
    userId: "proto-bart",
    name: "Bartholomew Featherstonehaugh-Cholmondly",
    slot: 1,
    role: "solver" as const,
  },
  {
    userId: "proto-anne",
    name: "Anneliese Okonkwo-Lindqvist",
    slot: 2,
    role: "solver" as const,
  },
  { userId: "proto-sena", name: "Sena", slot: 8, role: "solver" as const },
];

const b64url = (x: unknown): string =>
  btoa(JSON.stringify(x))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** A JWT-shaped token whose subject is the self member: LiveApp reads the sub for the role. */
export const TOKEN = `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url({
  sub: SELF,
  role: "authenticated",
  is_anonymous: false,
  exp: 4102444800,
})}.sig`;

const maskOf = (p: Puzzle): Mask =>
  Array.from({ length: p.rows }, (_, r) =>
    Array.from({ length: p.cols }, (_, c) =>
      p.blocks.has(r * p.cols + c) ? "#" : ".",
    ).join(""),
  );

// ---- the room

const five = endgameFixture("five");
const puzzle = withProse(five.puzzle);
const CELLS = puzzle.cols * puzzle.rows;

/** Fixture writers folded onto the four people. */
const personOf = (fixtureUser: string): string => {
  const n = Number(fixtureUser.split("-").pop()) - 1;
  return PEOPLE[n % PEOPLE.length]!.userId;
};

interface WireCell {
  v: string | null;
  by: string | null;
  p?: true;
}

function boardCells(): { cells: WireCell[]; wrong: number[] } {
  const cells: WireCell[] = Array.from({ length: CELLS }, () => ({
    v: null,
    by: null,
  }));
  const events = five.keystrokes.events;
  for (const ev of events.slice(0, Math.floor(events.length * 0.55))) {
    cells[ev.cell] =
      ev.value === null
        ? { v: null, by: null }
        : { v: ev.value, by: personOf(ev.userId) };
  }
  // Three wrong letters a room check marked, and four pencilled guesses.
  const filled = cells.flatMap((c, i) => (c.v !== null ? [i] : []));
  const wrong = [filled[9]!, filled[23]!, filled[41]!];
  for (const cell of wrong) {
    const right = cells[cell]!.v!;
    cells[cell] = { ...cells[cell]!, v: right === "E" ? "A" : "E" };
  }
  const open = cells.flatMap((c, i) =>
    c.v === null && !puzzle.blocks.has(i) ? [i] : [],
  );
  for (const cell of open.slice(4, 8))
    cells[cell] = {
      v: five.letters.get(cell) ?? "S",
      by: "proto-anne",
      p: true,
    };
  for (const b of puzzle.blocks) cells[b] = { v: null, by: null };
  return { cells, wrong };
}

const clueView = (list: Puzzle["acrossClues"]) =>
  list.map((c) => ({
    number: c.number,
    text: c.text ?? "",
    cellIndices: [...c.cells],
  }));

const VIEW = {
  puzzle: {
    rows: puzzle.rows,
    cols: puzzle.cols,
    blocks: [...puzzle.blocks],
    circles: [...puzzle.circles],
    clues: {
      across: clueView(puzzle.acrossClues),
      down: clueView(puzzle.downClues),
    },
  },
  members: PEOPLE.map((p, i) => ({
    userId: p.userId,
    role: p.role,
    joinedAt: new Date(Date.UTC(2026, 11, 19, 20, i)).toISOString(),
  })),
  session: { ws: WS },
  name: "Friday five",
  inviteCode: "QX7RM2KD",
  puzzleTitle: "Space Age",
  puzzleAuthor: "A. Fixture",
};

function welcome() {
  const { cells, wrong } = boardCells();
  const openCell = (from: number) => {
    for (let i = from; i < CELLS; i++)
      if (cells[i]!.v === null && !puzzle.blocks.has(i)) return i;
    return 0;
  };
  return {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: SELF, role: "host" },
    board: {
      seq: 400,
      status: "ongoing",
      firstFillAt: new Date(Date.now() - 14 * 60_000).toISOString(),
      completedAt: null,
      abandonedAt: null,
      cells,
      checkedWrongCells: wrong,
      checkCount: 1,
      checkVote: null,
      participants: PEOPLE.map((p) => ({
        userId: p.userId,
        displayName: p.name,
        avatarUrl: null,
        color: wire(p.slot),
        role: p.role,
        connected: true,
      })),
      cursors: [
        { userId: "proto-bart", cell: openCell(60), direction: "across" },
        { userId: "proto-anne", cell: openCell(130), direction: "down" },
        { userId: "proto-sena", cell: openCell(175), direction: "across" },
      ],
      recentCommandIds: [],
      stats: null,
    },
  };
}

// ---- the shelf

const iso = (minutesAgo: number): string =>
  new Date(Date.now() - minutesAgo * 60_000).toISOString();
const member = (p: (typeof PEOPLE)[number]) => ({
  userId: p.userId,
  name: p.name,
  avatarUrl: null,
  role: p.role,
});
const extra = (id: string, name: string) => ({
  userId: id,
  name,
  avatarUrl: null,
  role: "solver" as const,
});

function summary(
  gameId: string,
  name: string,
  fixture: string,
  members: ReturnType<typeof member>[],
  state: { activeAgo: number; completedAgo?: number },
) {
  const f = endgameFixture(fixture);
  return {
    gameId,
    name,
    role: "host",
    createdAt: iso(state.activeAgo + 90),
    createdBy: SELF,
    memberCount: members.length,
    members,
    inviteCode: "QX7RM2KD",
    completedAt:
      state.completedAgo === undefined ? null : iso(state.completedAgo),
    abandonedAt: null,
    lastActivityAt: iso(state.activeAgo),
    puzzle: {
      puzzleId: `pz-${gameId.slice(0, 6)}`,
      rows: f.puzzle.rows,
      cols: f.puzzle.cols,
      title: f.name,
      mask: maskOf(f.puzzle),
    },
  };
}

const GAMES = [
  summary(ROOM, "Friday five", "five", PEOPLE.map(member), { activeAgo: 1 }),
  summary(
    "a1b2c3d4-0000-4000-8000-000000000002",
    "Sunday with Tomasz",
    "sittings",
    [member(PEOPLE[0]!), extra("u-tomasz", "Tomasz Wiśniewski")],
    { activeAgo: 55 },
  ),
  summary(
    "a1b2c3d4-0000-4000-8000-000000000003",
    "Friendsgiving table",
    "seven",
    [
      member(PEOPLE[0]!),
      member(PEOPLE[1]!),
      member(PEOPLE[2]!),
      extra("u-jules", "Jules"),
      extra("u-ivo", "Ivo"),
      extra("u-lux", "Lux"),
      extra("u-wen", "Wen"),
    ],
    { activeAgo: 60 * 5 },
  ),
  summary(
    "a1b2c3d4-0000-4000-8000-000000000004",
    "Warm-up",
    "solo",
    [member(PEOPLE[0]!)],
    { activeAgo: 60 * 26, completedAgo: 60 * 26 },
  ),
  summary(
    "a1b2c3d4-0000-4000-8000-000000000005",
    "The big one",
    "big",
    [member(PEOPLE[0]!), member(PEOPLE[3]!), extra("u-aiko", "Aiko")],
    { activeAgo: 60 * 50, completedAgo: 60 * 50 },
  ),
  summary(
    "a1b2c3d4-0000-4000-8000-000000000006",
    "Thursday four",
    "four",
    [member(PEOPLE[0]!), member(PEOPLE[1]!), member(PEOPLE[3]!)],
    { activeAgo: 60 * 72, completedAgo: 60 * 72 },
  ),
];

const PUZZLES = GAMES.slice(0, 4).map((g, i) => ({
  puzzleId: g.puzzle.puzzleId,
  createdAt: iso(60 * 24 * (i + 2)),
  rows: g.puzzle.rows,
  cols: g.puzzle.cols,
  features: null,
  title: g.puzzle.title,
  author: "A. Fixture",
  mask: g.puzzle.mask,
}));

const ME = {
  userId: SELF,
  displayName: PEOPLE[0]!.name,
  isAnonymous: false,
  avatarUrl: null,
  needsName: false,
  reactionSet: null,
};

// ---- the wiring

function answer(
  path: string,
  method: string,
): { status: number; body: unknown } {
  if (path === "/games" && method === "GET")
    return { status: 200, body: { games: GAMES } };
  if (path === "/puzzles" && method === "GET")
    return { status: 200, body: { puzzles: PUZZLES } };
  if (path === "/me") return { status: 200, body: ME };
  if (path === `/games/${ROOM}`) return { status: 200, body: VIEW };
  if (path.endsWith("/screens")) return { status: 200, body: { screens: [] } };
  if (path.endsWith("/picks")) return { status: 200, body: { picks: [] } };
  return {
    status: 404,
    body: { error: "NOT_FOUND", message: "not in the prototype" },
  };
}

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = 0;
  url: string;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  private seq = 400;

  constructor(url: string) {
    this.url = url;
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.(new Event("open"));
    }, 20);
  }

  private push(msg: unknown): void {
    setTimeout(() => {
      if (this.readyState !== 1) return;
      this.onmessage?.(
        new MessageEvent("message", { data: JSON.stringify(msg) }),
      );
    }, 30);
  }

  send(data: string): void {
    const msg = JSON.parse(data) as {
      type: string;
      commandId?: string;
      cell?: number;
      value?: string;
      pencil?: true;
    };
    if (msg.type === "hello") this.push(welcome());
    else if (msg.type === "placeLetter" || msg.type === "clearCell") {
      this.seq += 1;
      this.push({
        type: "cellSet",
        seq: this.seq,
        cell: msg.cell,
        value: msg.type === "placeLetter" ? msg.value : null,
        by: SELF,
        commandId: msg.commandId,
        at: new Date().toISOString(),
        ...(msg.pencil === true ? { pencil: true } : {}),
      });
    }
  }

  close(code = 1000): void {
    this.readyState = 3;
    this.onclose?.(new CloseEvent("close", { code, wasClean: true }));
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

/** Answer the prototype's API and socket in the page; every other request passes through. */
export function installFakeBackend(): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (!url.startsWith(API)) return realFetch(input, init);
    const { status, body } = answer(
      new URL(url).pathname.replace("/api", ""),
      init?.method ?? "GET",
    );
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
  };
  const RealSocket = window.WebSocket;
  const Proto = function (
    this: unknown,
    url: string | URL,
    protocols?: string | string[],
  ) {
    const href = String(url);
    if (href.startsWith(WS)) return new FakeSocket(href);
    return new RealSocket(url, protocols);
  } as unknown as typeof WebSocket;
  Object.assign(Proto, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = Proto;
}
