// Runs every case of vectors/crews (PROTOCOL.md section 12d) against the functions beside this file.
// The vectors were written first and outrank them (CLAUDE.md). A `then` is exact, so each result is
// compared whole; vectors/crews/README.md says which keys may be left out for null or empty.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { initialOf, wholeName } from "../display-name";
import { crewTitle } from "./names";
import type { CrewTitle, NamedPerson } from "./names";
import { nearestCrew } from "./nearest";
import { crewNotification, crewNotificationForAndroid } from "./notification";
import type {
  CrewNotificationForAndroid,
  CrewNotificationSent,
  InvitationToSend,
} from "./notification";
import { readDevice, readForgetDevice } from "../device";
import type { Device } from "../device";
import type { NearCrew, NearestInput } from "./nearest";
import { crewsToOffer } from "./offered";
import type { CrewOffered, OfferedInput } from "./offered";
import { filledPart } from "./filled";
import type { FilledPart } from "./filled";
import { crewsToInvite } from "./inviting";
import { mayRemovePuzzle } from "./removing";
import type { RemovingInput } from "./removing";
import { placeInvitations } from "./placement";
import type { Placement, PlacementInput } from "./placement";
import { afterCrewAct, askOnStart } from "./quiet";
import type { AskedPerson, CrewAct, CrewSwitch, PastInvitation } from "./quiet";
import {
  holdsChair,
  invitationLists,
  invitationState,
  joinOutcome,
} from "./state";
import type {
  InvitationFacts,
  InvitationLists,
  InvitationRow,
  InvitationState,
  JoinOutcome,
} from "./state";
import { chairOrder, longestIn, tableSeats } from "./table";
import type { ChairFacts, Seat } from "./table";
import { layAsSolved, layStones, nextStone } from "./stones";
import type { Stone, StoneSize } from "./stones";
import {
  inOrderSolved,
  nextPlace,
  paintingFor,
  paintingOf,
  standingOn,
} from "./tiles";
import type { CrewPainting, TilePlace } from "./tiles";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../vectors/crews",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;

interface Case<G, T> {
  readonly name: string;
  readonly given: G;
  readonly then: T;
}

/** Every case is a test, and none is skipped without a word: the count is pinned beside the call. */
function each<C extends { readonly name: string }>(
  title: string,
  cases: readonly C[],
  count: number,
  run: (c: C) => void,
): void {
  describe(title, () => {
    it(`has ${count} cases, each with its own name`, () => {
      expect(cases).toHaveLength(count);
      expect(new Set(cases.map((c) => c.name)).size).toBe(count);
    });
    for (const c of cases) it(c.name, () => run(c));
  });
}

it("reads every file of vectors/crews", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "devices.json",
    "filled.json",
    "inviting.json",
    "names.json",
    "nearest.json",
    "notification.json",
    "numbers.json",
    "offered.json",
    "painting.json",
    "placement.json",
    "places.json",
    "quiet.json",
    "removing.json",
    "standing.json",
    "state.json",
    "stones.json",
    "table.json",
  ]);
});

type Now = { readonly now: string };
const state = read<{
  state: Case<InvitationFacts & Now, InvitationState>[];
  chair: Case<InvitationFacts & Now, boolean>[];
  join: Case<InvitationFacts & Now, JoinOutcome>[];
  list: Case<Now & { invitations: InvitationRow[] }, InvitationLists>[];
}>("state.json");

each("crews/state.json: state", state.state, 43, ({ given, then }) => {
  expect(invitationState(given, given.now)).toEqual(then);
});
each("crews/state.json: chair", state.chair, 10, ({ given, then }) => {
  expect(holdsChair(given)).toBe(then);
});
each("crews/state.json: join", state.join, 23, ({ given, then }) => {
  expect(joinOutcome(given)).toEqual(then);
});
each("crews/state.json: list", state.list, 34, ({ given, then }) => {
  expect(invitationLists(given.invitations, given.now)).toEqual(then);
  expect(invitationLists([...given.invitations].reverse(), given.now)).toEqual(
    then,
  );
});

const quiet = read<{
  ask: Case<
    Now & { person: AskedPerson; invitations: PastInvitation[] },
    { ask: boolean; goesQuiet: boolean }
  >[];
  after: {
    name: string;
    given: CrewSwitch;
    do: CrewAct;
    at: string;
    then: { person: CrewSwitch; invitations: string; notice: boolean };
  }[];
}>("quiet.json");

each("crews/quiet.json: ask", quiet.ask, 29, ({ given, then }) => {
  expect(askOnStart(given.person, given.invitations, given.now)).toEqual(then);
});
each("crews/quiet.json: after", quiet.after, 12, (c) => {
  expect(afterCrewAct(c.given, c.do, c.at)).toEqual(c.then);
});

/** An absent key of a placement is empty (README.md). */
const NOWHERE: Placement = {
  count: 0,
  band: null,
  passed: [],
  notices: [],
  toast: null,
  card: null,
  arrives: null,
  aside: [],
  told: [],
};

each(
  "crews/placement.json",
  read<Case<PlacementInput, Partial<Placement>>[]>("placement.json"),
  64,
  ({ given, then }) => {
    for (const key of Object.keys(then)) expect(NOWHERE).toHaveProperty(key);
    // `undefined` keys are dropped: a card that is not over has no `ended`.
    expect(placeInvitations(given)).toEqual({ ...NOWHERE, ...then });
  },
);

const names = read<{
  crew: Case<
    { name: string | null; people: NamedPerson[]; you: string | null },
    CrewTitle
  >[];
  whole: { name: string; input: string | null; then: string | null }[];
  initial: { name: string; input: string; then: string }[];
}>("names.json");

each("crews/names.json: crew", names.crew, 15, ({ given, then }) => {
  expect(crewTitle(given, given.you)).toEqual(then);
});
each("crews/names.json: whole", names.whole, 15, (c) => {
  expect(wholeName(c.input)).toBe(c.then);
});
each("crews/names.json: initial", names.initial, 14, (c) => {
  expect(initialOf(c.input)).toBe(c.then);
});

each(
  "crews/nearest.json",
  read<{ nearest: Case<NearestInput, NearCrew | null>[] }>("nearest.json")
    .nearest,
  34,
  ({ given, then }) => {
    expect(nearestCrew(given)).toEqual(then);
  },
);

each(
  "crews/offered.json",
  read<{ offered: Case<OfferedInput, CrewOffered[]>[] }>("offered.json")
    .offered,
  23,
  ({ given, then }) => {
    expect(crewsToOffer(given)).toEqual(then);
  },
);

each(
  "crews/inviting.json",
  read<{ inviting: Case<NearestInput, string[]>[] }>("inviting.json").inviting,
  19,
  ({ given, then }) => {
    expect(crewsToInvite(given)).toEqual(then);
  },
);

each(
  "crews/filled.json",
  read<{
    filled: Case<{ filled: number; squares: number }, FilledPart | null>[];
  }>("filled.json").filled,
  25,
  ({ given, then }) => {
    expect(filledPart(given.filled, given.squares)).toBe(then);
  },
);

each(
  "crews/removing.json",
  read<{ mayRemove: Case<RemovingInput, boolean>[] }>("removing.json")
    .mayRemove,
  12,
  ({ given, then }) => {
    expect(mayRemovePuzzle(given)).toBe(then);
  },
);

const table = read<{
  order: Case<{ people: ChairFacts[] }, string[]>[];
  seats: Case<{ people: string[]; you: string | null }, { seats: Seat[] }>[];
  longestIn: Case<{ people: ChairFacts[] }, string | null>[];
}>("table.json");

each("crews/table.json: order", table.order, 4, ({ given, then }) => {
  expect(chairOrder(given.people).map((p) => p.userId)).toEqual(then);
  expect(chairOrder([...given.people].reverse()).map((p) => p.userId)).toEqual(
    then,
  );
});
each("crews/table.json: seats", table.seats, 16, ({ given, then }) => {
  const seats = tableSeats(given.people, given.you);
  expect(seats.map((s) => s.userId)).toEqual(then.seats.map((s) => s.userId));
  seats.forEach((seat, i) => {
    expect(Math.abs(seat.angle - then.seats[i]!.angle)).toBeLessThan(0.001);
  });
});
each("crews/table.json: longestIn", table.longestIn, 6, ({ given, then }) => {
  expect(longestIn(given.people)?.userId ?? null).toBe(then);
});

// `read` is what a phone does, so the phones run it.
const places = read<{
  next: Case<{ crewId: string; laid: readonly TilePlace[] }, TilePlace>[];
  run: Case<{ crewId: string; count: number }, TilePlace[]>[];
}>("places.json");

each("crews/places.json: next", places.next, 8, ({ given, then }) => {
  expect(nextPlace(given.crewId, given.laid)).toEqual(then);
});
each("crews/places.json: run", places.run, 2, ({ given, then }) => {
  const laid: TilePlace[] = [];
  while (laid.length < given.count) laid.push(nextPlace(given.crewId, laid));
  expect(laid).toEqual(then);
});

const stones = read<{
  next: Case<
    { crewId: string; laid: readonly Stone[] } & StoneSize,
    TilePlace
  >[];
  run: Case<
    { crewId: string; sizes: readonly (readonly [number, number])[] },
    (readonly [number, number])[]
  >[];
  solved: Case<
    {
      crewId: string;
      joined: readonly ({ gameId: string; completedAt: string } & StoneSize)[];
      out: readonly string[];
    },
    (readonly [string, number, number])[]
  >[];
}>("stones.json");

each("crews/stones.json: next", stones.next, 15, ({ given, then }) => {
  const { crewId, laid, cols, rows } = given;
  expect(nextStone(crewId, laid, { cols, rows })).toEqual(then);
});
each("crews/stones.json: run", stones.run, 4, ({ given, then }) => {
  const sizes = given.sizes.map(([cols, rows]) => ({ cols, rows }));
  const all = layStones(given.crewId, [], sizes);
  expect(all.map(({ x, y }) => [x, y])).toEqual(then);
  // One at a time comes to the same, so none of them moves for one that comes later.
  const half = Math.floor(sizes.length / 2);
  const first = layStones(given.crewId, [], sizes.slice(0, half));
  expect(all.slice(0, half)).toEqual(first);
  expect(layStones(given.crewId, first, sizes.slice(half))).toEqual(
    all.slice(half),
  );
});
each("crews/stones.json: solved", stones.solved, 8, ({ given, then }) => {
  const joined = given.joined.map(({ cols, rows, ...one }) => ({
    ...one,
    size: { cols, rows },
  }));
  const left = joined.filter((one) => !given.out.includes(one.gameId));
  const says = (
    floor: readonly { readonly gameId: string; readonly stone: TilePlace }[],
  ) => floor.map(({ gameId, stone }) => [gameId, stone.x, stone.y]);
  expect(says(layAsSolved(given.crewId, left))).toEqual(then);
  // Looked at each time one joins, and worked out from what lay there, it comes to the same.
  let floor = layAsSolved(given.crewId, joined.slice(0, 0));
  for (let i = 1; i <= joined.length; i += 1)
    floor = layAsSolved(given.crewId, joined.slice(0, i), floor);
  expect(says(layAsSolved(given.crewId, left, floor))).toEqual(then);
});

each(
  "crews/painting.json",
  read<{
    painting: Case<
      {
        squares: number;
        placed: readonly { cell: number; userId: string }[];
        slots: Record<string, number>;
        crew: readonly string[];
      },
      CrewPainting
    >[];
  }>("painting.json").painting,
  6,
  ({ given, then }) => {
    expect(
      paintingFor(
        paintingOf(given.squares, given.placed, given.slots),
        given.crew,
      ),
    ).toEqual(then);
  },
);

each(
  "crews/numbers.json",
  read<{
    numbers: Case<{ gameId: string; completedAt: string }[], string[]>[];
  }>("numbers.json").numbers,
  6,
  ({ given, then }) => {
    expect(inOrderSolved(given).map((one) => one.gameId)).toEqual(then);
  },
);

each(
  "crews/standing.json",
  read<{
    standing: Case<
      { leads: (string | null)[]; shown: number },
      Record<string, number>
    >[];
  }>("standing.json").standing,
  5,
  ({ given, then }) => {
    expect(Object.fromEntries(standingOn(given.leads, given.shown))).toEqual(
      then,
    );
  },
);

each(
  "crews/notification.json: made",
  read<{ made: Case<InvitationToSend, CrewNotificationSent>[] }>(
    "notification.json",
  ).made,
  5,
  ({ given, then }) => {
    // Strict: a field that is there and undefined is not one that is left out.
    expect(crewNotification(given)).toStrictEqual(then);
  },
);

each(
  "crews/notification.json: madeAndroid",
  read<{ madeAndroid: Case<InvitationToSend, CrewNotificationForAndroid>[] }>(
    "notification.json",
  ).madeAndroid,
  5,
  ({ given, then }) => {
    expect(crewNotificationForAndroid(given)).toStrictEqual(then);
  },
);

interface Body<T> {
  readonly name: string;
  readonly input: unknown;
  readonly then: T | null;
}
const devices = read<{ register: Body<Device>[]; forget: Body<string>[] }>(
  "devices.json",
);
each("crews/devices.json: register", devices.register, 79, (c) => {
  expect(readDevice(c.input)).toStrictEqual(c.then);
});
each("crews/devices.json: forget", devices.forget, 12, (c) => {
  expect(readForgetDevice(c.input)).toBe(c.then);
});
