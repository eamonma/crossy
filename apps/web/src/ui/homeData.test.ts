// The home's pure formatters, plus the fetchers' bearer resolution. These are display
// helpers, not invariant guards, so the names describe behavior rather than citing an
// INV-n. The `now` parameter is what makes the formatters deterministic to pin. Words come
// from the copy catalog (copy/rooms.yaml, copy/puzzles.yaml, copy/common.yaml), so the tests
// pin which message and which count a formatter picks, never the English.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import {
  type Bearer,
  compactTime,
  deleteAccount,
  featureLabels,
  fetchGames,
  gameTitle,
  geometry,
  isAbandoned,
  isCompleted,
  lastTouched,
  membersOf,
  partitionRooms,
  homeShelves,
  canCopyInvite,
  recentsRestingRows,
  roomState,
  puzzleTitle,
  relativeTime,
  sortByActivity,
  type GameSummary,
  type PuzzleSummary,
} from "./homeData";

// A fixed instant: every formatter below reads a delta from it.
const NOW = new Date(2026, 6, 9, 12, 0, 0);

// relativeTime is a delta (now - then), so a UTC instant is fine for it.
function iso(daysAgo: number, hoursAgo = 0): string {
  return new Date(
    NOW.getTime() - daysAgo * 86_400_000 - hoursAgo * 3_600_000,
  ).toISOString();
}

// A placeholder all-playable silhouette sized to the fixture geometry; the formatter tests below
// never read the mask, so a plain grid keeps the builders honest to the shape without noise.
const PLAIN_15 = Array.from({ length: 15 }, () => ".".repeat(15));

function game(over: Partial<GameSummary> = {}): GameSummary {
  return {
    gameId: "g1",
    name: null,
    role: "host",
    createdAt: "2026-07-09T12:00:00",
    createdBy: "u1",
    memberCount: 1,
    completedAt: null,
    abandonedAt: null,
    lastActivityAt: null,
    puzzle: { puzzleId: "p1", rows: 15, cols: 15, title: null, mask: PLAIN_15 },
    ...over,
  };
}

function puzzle(over: Partial<PuzzleSummary> = {}): PuzzleSummary {
  return {
    puzzleId: "p1",
    createdAt: "2026-07-09T12:00:00",
    rows: 15,
    cols: 15,
    features: null,
    title: null,
    author: null,
    mask: PLAIN_15,
    ...over,
  };
}

describe("geometry", () => {
  it("reads common.geometry, cols first", () => {
    expect(geometry(15, 15)).toBe(Copy.common.geometry({ cols: 15, rows: 15 }));
    expect(geometry(5, 7)).toBe(Copy.common.geometry({ cols: 5, rows: 7 }));
  });
});

describe("gameTitle", () => {
  it("prefers a trimmed name", () => {
    expect(gameTitle(game({ name: "  Sunday themeless  " }))).toBe(
      "Sunday themeless",
    );
  });
  it("falls back to the puzzle's title when the room is unnamed", () => {
    const g = game({
      name: null,
      puzzle: {
        puzzleId: "p1",
        rows: 15,
        cols: 15,
        title: "NYT 2026-07-05",
        mask: PLAIN_15,
      },
    });
    expect(gameTitle(g)).toBe("NYT 2026-07-05");
  });
  it("falls back to common.untitledRoom when unnamed and untitled", () => {
    expect(gameTitle(game({ name: null, createdAt: iso(0) }))).toBe(
      Copy.common.untitledRoom({ cols: 15, rows: 15 }),
    );
  });
  it("passes cols and rows by name, so a non-square grid reads width first", () => {
    const wide = game({
      puzzle: { puzzleId: "p1", rows: 15, cols: 21, title: null, mask: [] },
    });
    expect(gameTitle(wide)).toBe(
      Copy.common.untitledRoom({ cols: 21, rows: 15 }),
    );
  });
  it("treats an empty name as unnamed", () => {
    expect(gameTitle(game({ name: "   " }))).toBe(
      Copy.common.untitledRoom({ cols: 15, rows: 15 }),
    );
  });
});

describe("roomState (the state code rooms.card.label and rooms.sidebar.row select on)", () => {
  it("is solved once completedAt is set", () => {
    expect(roomState(game({ completedAt: "2026-07-08T10:00:00Z" }))).toBe(
      "solved",
    );
  });
  it("is ended once abandonedAt is set", () => {
    expect(roomState(game({ abandonedAt: "2026-07-08T10:00:00Z" }))).toBe(
      "ended",
    );
  });
  it("is live otherwise", () => {
    expect(roomState(game())).toBe("live");
  });
});

describe("isCompleted", () => {
  it("is false while ongoing (completedAt null)", () => {
    expect(isCompleted(game({ completedAt: null }))).toBe(false);
  });
  it("is true once a completion timestamp is present", () => {
    expect(isCompleted(game({ completedAt: "2026-07-08T10:00:00Z" }))).toBe(
      true,
    );
  });
});

describe("membersOf (the row member stack, PROTOCOL section 12/14)", () => {
  it("returns the row's members as sent: display identity, join-ordered by the server", () => {
    const g = game({
      memberCount: 2,
      members: [
        {
          userId: "u1",
          name: "Ana",
          avatarUrl: "https://cdn.example/a.png",
          role: "host",
        },
        // A guest seats spectator; there is no guest flag on the wire (section 12), and a
        // memberless mirror avatar arrives as a first-class null (section 4 fallback rule).
        { userId: "u2", name: "Guest", avatarUrl: null, role: "spectator" },
      ],
    });
    expect(membersOf(g)).toHaveLength(2);
    expect(membersOf(g)[0]).toEqual({
      userId: "u1",
      name: "Ana",
      avatarUrl: "https://cdn.example/a.png",
      role: "host",
    });
    expect(membersOf(g)[1]?.role).toBe("spectator");
  });
  it("reads an absent members field as empty (older server, PROTOCOL section 14)", () => {
    // game() builds a row without `members`, exactly what a pre-stack server sends.
    const g = game();
    expect(g.members).toBeUndefined();
    expect(membersOf(g)).toEqual([]);
  });
});

describe("lastTouched", () => {
  it("is the activity time when the game has been played", () => {
    expect(
      lastTouched(
        game({
          createdAt: "2026-07-01T12:00:00Z",
          lastActivityAt: "2026-07-08T09:00:00Z",
        }),
      ),
    ).toBe("2026-07-08T09:00:00Z");
  });
  it("falls back to createdAt for an unplayed game", () => {
    expect(
      lastTouched(
        game({ createdAt: "2026-07-01T12:00:00Z", lastActivityAt: null }),
      ),
    ).toBe("2026-07-01T12:00:00Z");
  });
});

describe("sortByActivity (matches the server's within-page order, PROTOCOL section 12)", () => {
  it("puts the most recently active game first", () => {
    const a = game({ gameId: "a", lastActivityAt: "2026-07-01T00:00:00Z" });
    const b = game({ gameId: "b", lastActivityAt: "2026-07-03T00:00:00Z" });
    const c = game({ gameId: "c", lastActivityAt: "2026-07-02T00:00:00Z" });
    expect(sortByActivity([a, b, c]).map((g) => g.gameId)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });
  it("sorts a played game ahead of a rival created before its last touch", () => {
    const played = game({
      gameId: "played",
      createdAt: "2026-01-01T00:00:00Z",
      lastActivityAt: "2026-06-01T00:00:00Z",
    });
    const unplayed = game({
      gameId: "unplayed",
      createdAt: "2026-05-01T00:00:00Z",
      lastActivityAt: null,
    });
    // Coalesce keys: played on 2026-06-01, unplayed on its createdAt 2026-05-01, so played leads.
    expect(sortByActivity([unplayed, played]).map((g) => g.gameId)).toEqual([
      "played",
      "unplayed",
    ]);
  });
  it("sorts a freshly created unplayed game above an older game with older activity (coalesce rule)", () => {
    // Owner ruling: creating a room is its first activity, so the key is COALESCE(lastActivityAt,
    // createdAt). A fresh unplayed game (recent createdAt, no play) outranks an older game whose
    // last activity predates that creation, rather than sorting below it.
    const played = game({
      gameId: "played",
      createdAt: "2026-01-01T00:00:00Z",
      lastActivityAt: "2026-06-01T00:00:00Z",
    });
    const freshUnplayed = game({
      gameId: "fresh",
      createdAt: "2026-06-10T00:00:00Z",
      lastActivityAt: null,
    });
    expect(
      sortByActivity([played, freshUnplayed]).map((g) => g.gameId),
    ).toEqual(["fresh", "played"]);
  });
  it("orders unplayed games by createdAt, newest first", () => {
    const older = game({
      gameId: "older",
      createdAt: "2026-05-01T00:00:00Z",
      lastActivityAt: null,
    });
    const newer = game({
      gameId: "newer",
      createdAt: "2026-05-09T00:00:00Z",
      lastActivityAt: null,
    });
    expect(sortByActivity([older, newer]).map((g) => g.gameId)).toEqual([
      "newer",
      "older",
    ]);
  });
  it("does not mutate its input", () => {
    const input = [
      game({ gameId: "a", lastActivityAt: "2026-07-01T00:00:00Z" }),
      game({ gameId: "b", lastActivityAt: "2026-07-03T00:00:00Z" }),
    ];
    const before = input.map((g) => g.gameId);
    sortByActivity(input);
    expect(input.map((g) => g.gameId)).toEqual(before);
  });
});

describe("isAbandoned (the ended-shelf predicate, PROTOCOL section 12)", () => {
  it("is true only for a game with a non-null abandonedAt, and never overlaps isCompleted", () => {
    const ended = game({ abandonedAt: "2026-07-08T00:00:00Z" });
    const solved = game({ completedAt: "2026-07-08T00:00:00Z" });
    const live = game({});
    expect(isAbandoned(ended)).toBe(true);
    expect(isCompleted(ended)).toBe(false);
    expect(isAbandoned(solved)).toBe(false);
    expect(isAbandoned(live)).toBe(false);
  });
});

describe("partitionRooms (the shelf's live/solved/ended split, PROTOCOL section 12)", () => {
  it("splits live, solved, and host-ended, preserving order within each group", () => {
    const live1 = game({ gameId: "l1" });
    const solved1 = game({ gameId: "s1", completedAt: "2026-07-08T00:00:00Z" });
    const ended1 = game({ gameId: "e1", abandonedAt: "2026-07-08T06:00:00Z" });
    const live2 = game({ gameId: "l2" });
    const solved2 = game({ gameId: "s2", completedAt: "2026-07-09T00:00:00Z" });
    const ended2 = game({ gameId: "e2", abandonedAt: "2026-07-09T06:00:00Z" });
    const { live, solved, ended } = partitionRooms([
      live1,
      solved1,
      ended1,
      live2,
      solved2,
      ended2,
    ]);
    expect(live.map((g) => g.gameId)).toEqual(["l1", "l2"]);
    expect(solved.map((g) => g.gameId)).toEqual(["s1", "s2"]);
    expect(ended.map((g) => g.gameId)).toEqual(["e1", "e2"]);
  });
  it("keeps an abandoned game out of the live shelf (the fix: it is ended, not live)", () => {
    const { live, solved, ended } = partitionRooms([
      game({ gameId: "a", abandonedAt: "2026-07-08T00:00:00Z" }),
    ]);
    expect(live).toEqual([]);
    expect(solved).toEqual([]);
    expect(ended.map((g) => g.gameId)).toEqual(["a"]);
  });
  it("gives empty terminal groups when everything is live (no empty headers)", () => {
    const { live, solved, ended } = partitionRooms([
      game({ gameId: "a" }),
      game({ gameId: "b" }),
    ]);
    expect(live.map((g) => g.gameId)).toEqual(["a", "b"]);
    expect(solved).toEqual([]);
    expect(ended).toEqual([]);
  });
  it("does not mutate its input", () => {
    const input = [
      game({ gameId: "a", completedAt: "2026-07-08T00:00:00Z" }),
      game({ gameId: "b", abandonedAt: "2026-07-08T00:00:00Z" }),
      game({ gameId: "c" }),
    ];
    const before = input.map((g) => g.gameId);
    partitionRooms(input);
    expect(input.map((g) => g.gameId)).toEqual(before);
  });
});

describe("recentsRestingRows (the sidebar's row count at rest, its skeleton count)", () => {
  it("includes recent rows for the first 24 hours and a separate archive header", () => {
    const rooms = [
      game({ completedAt: new Date(+NOW - 60000).toISOString() }),
      game({ completedAt: iso(8) }),
    ];
    expect(recentsRestingRows(rooms, NOW)).toBe(3);
    expect(recentsRestingRows(rooms, new Date(+NOW + 86400000 - 60000))).toBe(
      2,
    );
  });
  it("counts every live row and one collapsed header per non-empty terminal shelf", () => {
    expect(
      recentsRestingRows(
        [
          game({ gameId: "l1" }),
          game({ gameId: "l2" }),
          game({ gameId: "s1", completedAt: "2026-07-08T00:00:00Z" }),
          game({ gameId: "s2", completedAt: "2026-07-09T00:00:00Z" }),
          game({ gameId: "e1", abandonedAt: "2026-07-08T06:00:00Z" }),
        ],
        new Date("2026-08-01"),
      ),
    ).toBe(4);
  });
  it("an all-live list is just its rows (no empty headers)", () => {
    expect(
      recentsRestingRows([game({ gameId: "a" }), game({ gameId: "b" })]),
    ).toBe(2);
  });
  it("an empty list is zero", () => {
    expect(recentsRestingRows([])).toBe(0);
  });
});

describe("puzzleTitle", () => {
  it("prefers the parsed title, trimmed", () => {
    expect(puzzleTitle(puzzle({ title: "  Themeless 42 " }))).toBe(
      "Themeless 42",
    );
  });
  it("reads puzzles.untitled with the puzzle's geometry when the document carried none", () => {
    expect(puzzleTitle(puzzle({ title: null, cols: 21 }))).toBe(
      Copy.puzzles.untitled({ cols: 21, rows: 15 }),
    );
    expect(puzzleTitle(puzzle({ title: "  " }))).toBe(
      Copy.puzzles.untitled({ cols: 15, rows: 15 }),
    );
  });
});

describe("featureLabels", () => {
  it("is empty when there are no features", () => {
    expect(featureLabels(null)).toEqual([]);
    expect(featureLabels({})).toEqual([]);
  });
  it("lists present features in a fixed order", () => {
    expect(
      featureLabels({ shadedCircles: true, rebus: true, circles: true }),
    ).toEqual([
      Copy.puzzles.feature.rebus,
      Copy.puzzles.feature.circles,
      Copy.puzzles.feature.shaded,
    ]);
  });
});

/** An instant `ms` milliseconds before NOW. */
function before(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString();
}

describe("relativeTime", () => {
  const ago = Copy.common.time.ago;
  it("reads under 45 seconds as just now", () => {
    expect(relativeTime(iso(0, 0), NOW)).toBe(ago.justNow);
    expect(relativeTime(before(44_000), NOW)).toBe(ago.justNow);
  });
  it("uses one largest unit, rounded", () => {
    expect(relativeTime(before(45_000), NOW)).toBe(ago.minutes({ minutes: 1 }));
    expect(relativeTime(before(90 * 60_000), NOW)).toBe(
      ago.hours({ hours: 2 }),
    );
    expect(relativeTime(iso(0, 3), NOW)).toBe(ago.hours({ hours: 3 }));
    expect(relativeTime(iso(1), NOW)).toBe(ago.days({ days: 1 }));
    expect(relativeTime(iso(2), NOW)).toBe(ago.days({ days: 2 }));
    expect(relativeTime(iso(14), NOW)).toBe(ago.weeks({ weeks: 2 }));
    expect(relativeTime(iso(40), NOW)).toBe(ago.months({ months: 1 }));
    expect(relativeTime(iso(800), NOW)).toBe(ago.years({ years: 2 }));
  });
  it("clamps a future timestamp to just now rather than reading as the future", () => {
    const future = new Date(NOW.getTime() + 3 * 3_600_000).toISOString();
    expect(relativeTime(future, NOW)).toBe(ago.justNow);
  });
  it("is empty for an unparseable date", () => {
    expect(relativeTime("not-a-date", NOW)).toBe("");
  });
});

describe("compactTime (sidebar rows)", () => {
  const age = Copy.rooms.sidebar.age;
  it("reads under a minute as now", () => {
    expect(compactTime(iso(0, 0), NOW)).toBe(age.now);
    expect(compactTime(before(59_000), NOW)).toBe(age.now);
  });
  it("uses one largest unit, floored", () => {
    expect(compactTime(before(90 * 60_000), NOW)).toBe(age.hours({ hours: 1 }));
    expect(compactTime(iso(0, 3), NOW)).toBe(age.hours({ hours: 3 }));
    expect(compactTime(iso(2), NOW)).toBe(age.days({ days: 2 }));
    expect(compactTime(iso(14), NOW)).toBe(age.weeks({ weeks: 2 }));
    expect(compactTime(iso(90), NOW)).toBe(age.months({ months: 3 }));
    expect(compactTime(iso(800), NOW)).toBe(age.years({ years: 2 }));
  });
  it("clamps a future timestamp to now and is empty for garbage", () => {
    const future = new Date(NOW.getTime() + 3_600_000).toISOString();
    expect(compactTime(future, NOW)).toBe(age.now);
    expect(compactTime("not-a-date", NOW)).toBe("");
  });
});

describe("bearer resolution (fetchers ride a Bearer through the authedFetch seam)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves the bearer on every call, so a long-lived tab never rides a frozen token", async () => {
    const sent: (string | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        sent.push((init?.headers as Record<string, string>)["authorization"]);
        return new Response(JSON.stringify({ games: [] }));
      }),
    );
    const tokens = ["token-at-noon", "token-an-hour-later"];
    const bearer: Bearer = {
      getToken: () => Promise.resolve(tokens.shift() ?? null),
      refresh: () => Promise.resolve(null),
    };

    await fetchGames("https://api", bearer);
    await fetchGames("https://api", bearer);

    expect(sent).toEqual([
      "Bearer token-at-noon",
      "Bearer token-an-hour-later",
    ]);
  });

  it("refuses to dial signed out: a null token throws before any fetch", async () => {
    const dialed = vi.fn();
    vi.stubGlobal("fetch", dialed);

    await expect(
      fetchGames("https://api", {
        getToken: () => Promise.resolve(null),
        refresh: () => Promise.resolve(null),
      }),
    ).rejects.toThrow();
    expect(dialed).not.toHaveBeenCalled();
  });
});

// DELETE /account as a typed outcome, so Settings can say what went wrong without claiming
// "Nothing changed" (the API commits the tombstone before the vendor call; a retry completes it).
describe("deleteAccount", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const bearer: Bearer = {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  };

  it("is ok on a 2xx", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    expect(await deleteAccount("https://api", bearer)).toEqual({ ok: true });
  });

  it("INV-11: a 401 past the refresh is an expired sign-in, not a sign-out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    expect(await deleteAccount("https://api", bearer)).toEqual({
      ok: false,
      reason: "unauthorized",
    });
  });

  it("a signed-out bearer is an expired sign-in, and never dials", async () => {
    const dialed = vi.fn();
    vi.stubGlobal("fetch", dialed);
    expect(
      await deleteAccount("https://api", {
        getToken: () => Promise.resolve(null),
        refresh: () => Promise.resolve(null),
      }),
    ).toEqual({ ok: false, reason: "unauthorized" });
    expect(dialed).not.toHaveBeenCalled();
  });

  it("a transport failure is the network", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    expect(await deleteAccount("https://api", bearer)).toEqual({
      ok: false,
      reason: "network",
    });
  });

  it("any other status is unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 502 })),
    );
    expect(await deleteAccount("https://api", bearer)).toEqual({
      ok: false,
      reason: "unknown",
    });
  });
});

it("INV-4 keeps a week of solves newest first, archiving overflow and separating ended rooms", () => {
  const fresh = game({ completedAt: new Date(+NOW - 60000).toISOString() });
  const boundary = game({
    completedAt: new Date(+NOW - 7 * 86400000).toISOString(),
  });
  const old = game({
    completedAt: new Date(+NOW - 7 * 86400000 - 1).toISOString(),
  });
  const live = game({ members: [], memberCount: 0 });
  const ended = game({ abandonedAt: iso(1) });
  const rooms = [boundary, old, live, ended, fresh];
  expect(homeShelves(rooms, NOW, 3)).toEqual({
    live: [live],
    recent: [fresh, boundary],
    archive: [old],
    ended: [ended],
  });
  expect(homeShelves(rooms, NOW, 1).archive).toEqual([boundary, old]);
});
it("INV-4 offers the invite in a live room you are alone in, played in or not", () => {
  const solo = game({
    memberCount: 1,
    inviteCode: "ABCDEFGH",
    lastActivityAt: null,
  });
  expect(canCopyInvite(solo)).toBe(true);
  expect(canCopyInvite({ ...solo, lastActivityAt: iso(1) })).toBe(true);
  for (const patch of [
    { memberCount: 0 },
    { memberCount: 2 },
    { inviteCode: "" },
    { completedAt: iso(1) },
    { abandonedAt: iso(1) },
  ])
    expect(canCopyInvite({ ...solo, ...patch })).toBe(false);
});
