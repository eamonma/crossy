// A room to step back in, for the lab behind `?demo=around` (AroundLab.tsx): any number of people on a 5,
// a 15 or a 21, with photos or none, somebody away, somebody watching, solved or not, in a crew or not. The
// real GameStore is fed the frames a session would send, and the few routes the view asks are answered here
// by the rules the server keeps (packages/protocol). Fixture only: no networking, no real game data.
import { freeSlots, wireColorForSlot } from "@crossy/protocol";
import type { Board as WireBoard, Cell, CrewBrief } from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import type { Puzzle } from "../domain/types";
import { endgameFixture } from "./endgameFixtures";
import { withProse } from "./endgameProse";
import { HARD_NAMES } from "./hardNames";
import { fixturePersonalities } from "./personalitiesFixture";
import { fixtureTitles } from "./titlesFixture";

const NAMES = [
  "Mara",
  "Ivo",
  "Sena",
  "Bartholomew Featherstonehaugh",
  "Dario",
  "Lux",
  "Wen",
  "Aiko",
  "Tomasz",
  "Noor",
  "Jules",
  "Priya Raghunathan",
];
const SLOTS = [1, 5, 2, 4, 3, 8, 6, 9, 0, 7, 10, 11];

export interface AroundOptions {
  readonly people: number;
  readonly size: 5 | 15 | 21;
  readonly photos: "all" | "some" | "none";
  readonly away: boolean;
  readonly watching: boolean;
  readonly solved: boolean;
  /** `some` is a crew of these people, `less` one without the last of them, `full` a crew of twelve and a
   * number a crew of so many, whoever is not here still to come. */
  readonly crew: "none" | "some" | "full" | "less" | number;
  /** Somebody has started the crew's next puzzle already. */
  readonly asks: boolean;
  readonly host: boolean;
  /** Nobody has typed. */
  readonly empty: boolean;
  readonly hardNames: boolean;
  /** One of the endgame's own rooms (endgameFixtures.ts), solved by the people in it: their titles, what
   * each was like, and the squares each placed. In place of `people`, `size` and `solved`. */
  readonly room: string | null;
}

export interface AroundRoom {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly selfId: string;
  readonly crew: CrewBrief | null;
  /** The routes this room answers. Null for one it has none of. */
  answer(method: string, path: string, body: unknown): Response | null;
  /** The others go on: each moves a square, and one of them writes when `types`. */
  step(types: boolean): void;
  /** Somebody else takes the first free colour. */
  steal(): void;
  /** The next of the crew comes in. */
  arrive(): void;
}

/* eslint-disable shadcn/no-raw-colors -- a drawn photograph's own colours, which no theme changes. */
/** A photo with a lot in it, since a rim has to read beside a busy one. */
export function photo(i: number): string {
  const [a, b, c] = [
    ["#6b4f3a", "#d9b48f", "#2f5d50"],
    ["#c9d3d9", "#8a5a44", "#20303c"],
    ["#e8c46a", "#5b3b2e", "#a33d2e"],
    ["#90a7b8", "#e7c9ab", "#3b2a4a"],
  ][i % 4]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${a}"/><path d="M0 ${26 - (i % 5)}L14 12 26 24 40 ${10 + (i % 7)}V40H0z" fill="${c}"/><circle cx="20" cy="17" r="8.500" fill="${b}"/><path d="M5 42q15-24 30 0z" fill="${i % 2 ? "#efe6d8" : "#1f2a33"}"/><path d="M11.500 15q8.500-13 17 0-8-5-17 0z" fill="${i % 3 ? "#2b1c14" : "#8d5a2b"}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
/* eslint-enable shadcn/no-raw-colors */

export function aroundRoom(asked: AroundOptions): AroundRoom {
  const cast = asked.room === null ? null : endgameFixture(asked.room).members;
  const o =
    cast === null ? asked : { ...asked, people: cast.length, solved: true };
  const f = endgameFixture(
    o.room ?? (o.size === 5 ? "solo" : o.size === 15 ? "five" : "big"),
  );
  const puzzle = withProse(f.puzzle);
  const count = puzzle.cols * puzzle.rows;
  const ids =
    cast?.map((m) => m.userId) ??
    Array.from({ length: o.people }, (_, i) => `around-${i}`);
  const nameOf = (i: number): string =>
    cast?.[i]?.name ??
    (o.hardNames ? HARD_NAMES[i % HARD_NAMES.length] : NAMES[i % 12])!;
  const slots: Record<string, number> = Object.fromEntries(
    ids.map((id, i) => [id, SLOTS[i % 12]!]),
  );
  const selfId = ids[0]!;
  // Who was first right in each square, shared out among however many there are.
  const owner = new Map<number, string>();
  for (const e of f.keystrokes.events)
    if (e.first)
      owner.set(
        e.cell,
        ids[
          o.people > f.members.length
            ? Math.floor((e.cell * 7 + (e.cell % 5) * 3) / 4) % o.people
            : Math.max(
                0,
                f.members.findIndex((m) => m.userId === e.userId),
              ) % o.people
        ]!,
      );
  const wire = (id: string): string => wireColorForSlot(id, slots[id]!);
  const isAway = (i: number): boolean =>
    o.away && (i === Math.min(2, o.people - 1) || (o.people > 9 && i === 9));
  const filled = (cell: number): boolean =>
    o.solved || (!o.empty && (cell * 37 + (cell % 11) * 5) % 100 < 58);
  const cells: Cell[] = Array.from({ length: count }, (_, cell) =>
    !puzzle.blocks.has(cell) && filled(cell)
      ? { v: f.letters.get(cell) ?? "A", by: owner.get(cell) ?? selfId }
      : { v: null, by: null },
  );
  const open = Array.from({ length: count }, (_, c) => c).filter(
    (c) => !puzzle.blocks.has(c) && cells[c]!.v === null,
  );
  const anywhere = Array.from({ length: count }, (_, c) => c).filter(
    (c) => !puzzle.blocks.has(c),
  );
  const at = new Map(
    ids.slice(1).map((id, i) => {
      const from = open.length > o.people ? open : anywhere;
      return [id, from[Math.floor(((i + 0.7) * from.length) / o.people)]!];
    }),
  );
  const start = Date.now() - 761_000;
  const board: WireBoard = {
    seq: 1,
    status: o.solved ? "completed" : "ongoing",
    firstFillAt: o.empty ? null : new Date(start).toISOString(),
    completedAt: o.solved ? new Date(start + 700_000).toISOString() : null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [],
    checkCount: 0,
    participants: ids.map((userId, i) => ({
      userId,
      displayName: nameOf(i),
      avatarUrl:
        o.photos === "all" || (o.photos === "some" && i % 2 === 1)
          ? photo(i)
          : null,
      color: wire(userId),
      role:
        i === 0 && o.watching
          ? "spectator"
          : (o.host ? i === 0 : i === 1)
            ? "host"
            : "solver",
      connected: !isAway(i),
    })),
    cursors: o.solved
      ? []
      : ids
          .map((userId, i) => ({ userId, i }))
          .slice(1)
          .filter(({ i }) => !isAway(i))
          .map(({ userId, i }) => ({
            userId,
            cell: at.get(userId)!,
            direction: i % 2 ? ("across" as const) : ("down" as const),
          })),
    recentCommandIds: [],
    stats: o.solved
      ? {
          solveTimeSeconds: 700,
          totalEvents: count,
          participantCount: o.people,
          checkCount: 0,
        }
      : null,
  } as WireBoard;
  const store = new GameStore({ transport: { send: () => {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: selfId, role: o.watching ? "spectator" : "solver" },
    board,
  });

  const crew: CrewBrief | null =
    o.crew === "none"
      ? null
      : {
          crewId: "around-crew",
          name: "Tuesday crew",
          people: [
            ...(o.crew === "less" ? ids.slice(0, -1) : ids),
            ...Array.from(
              {
                length: Math.max(
                  0,
                  (o.crew === "full" ? 12 : Number(o.crew) || 0) - o.people,
                ),
              },
              (_, i) => `gone-${i}`,
            ),
          ].map((userId, i) => ({
            userId,
            name: i < ids.length ? nameOf(i) : NAMES[i % 12]!,
            avatarUrl: null,
            slot: SLOTS[i % 12]!,
            joinedAt: new Date(0).toISOString(),
            // The last of a full crew has not answered yet.
            asked: o.crew === "full" && i === 11,
          })),
        };
  const held = (): Record<string, number> => ({
    ...Object.fromEntries((crew?.people ?? []).map((p) => [p.userId, p.slot])),
    ...slots,
  });
  const repaint = (userId: string): void => {
    const p = store.participants.find((one) => one.userId === userId)!;
    store.receive({
      type: "playerConnected",
      userId,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      color: wire(userId),
      role: p.role,
    });
  };
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  let turn = 0;
  let seq = 1;
  return {
    store,
    puzzle,
    selfId,
    crew,
    answer(method, path, body) {
      if (path.endsWith("/colour")) {
        const now = () => ({
          slot: slots[selfId]!,
          free: freeSlots(selfId, slots, held()),
        });
        if (method === "GET") return json(now());
        const { slot } = body as { slot: number };
        if (o.solved) return json({ error: "GAME_ENDED", how: "solved" }, 409);
        if (slot !== slots[selfId] && !now().free.includes(slot))
          return json({ error: "COLOUR_TAKEN", ...now() }, 409);
        slots[selfId] = slot;
        repaint(selfId);
        return json(now());
      }
      if (path.endsWith("/keystrokes"))
        return json({
          ...f.keystrokes,
          events: f.keystrokes.events.map((e) => ({
            ...e,
            userId: owner.get(e.cell) ?? selfId,
          })),
        });
      if (path.endsWith("/picks"))
        return json({
          pickerVersion: 1,
          picks: cast === null ? [] : f.picks,
          titles: { reveal: cast === null ? [] : fixtureTitles(f) },
          personalities: cast === null ? [] : fixturePersonalities(f),
        });
      if (path === "/crews" && crew !== null)
        return json({
          crews: [
            {
              ...crew,
              madeBy: selfId,
              canRemove: selfId,
              you: { invitations: "on", asked: [] },
              on: [],
              making: [],
              lastSolvedAt: null,
            },
          ],
        });
      if (path === "/crews") return json({ crews: [] });
      if (path === "/invitations")
        return json({
          waiting:
            !o.asks || crew === null
              ? []
              : [
                  {
                    invitationId: "around-next",
                    kind: "puzzle",
                    askedAt: new Date().toISOString(),
                    toast: true,
                    fromGameId: "around",
                    askedBy: {
                      userId: ids[1],
                      name: nameOf(1),
                      inCrew: true,
                    },
                    crew,
                    game: {
                      gameId: "around-g2",
                      title: "Second Breakfast",
                      rows: 3,
                      cols: 3,
                      mask: ["..#", "...", "#.."],
                      here: [ids[1]],
                    },
                    wait: null,
                  },
                ],
          passed: [],
          ended: [],
          notices: [],
        });
      return null;
    },
    step(types) {
      turn += 1;
      for (const p of store.participants) {
        if (p.userId === selfId || !p.connected) continue;
        const cell = at.get(p.userId)!;
        const next = anywhere[(anywhere.indexOf(cell) + 1) % anywhere.length]!;
        at.set(p.userId, next);
        store.receive({
          type: "cursor",
          userId: p.userId,
          cell: next,
          direction: "across",
        });
      }
      if (!types || open.length === 0) return;
      const cell = open.splice(turn % open.length, 1)[0]!;
      store.receive({
        type: "cellSet",
        seq: ++seq,
        cell,
        value: f.letters.get(cell) ?? "A",
        by: ids[(turn % (o.people - 1)) + 1]!,
        commandId: `around-step-${turn}`,
        at: new Date().toISOString(),
      });
    },
    arrive() {
      const next = crew?.people.find(
        ({ userId }) => !store.participants.some((p) => p.userId === userId),
      );
      if (next === undefined) return;
      slots[next.userId] = next.slot;
      store.receive({
        type: "playerConnected",
        userId: next.userId,
        displayName: next.name ?? "Someone",
        avatarUrl: null,
        color: wire(next.userId),
        role: "solver",
      });
    },
    steal() {
      const thief = ids[1]!;
      slots[thief] = freeSlots(thief, slots, held())[0] ?? slots[thief]!;
      repaint(thief);
    },
  };
}
