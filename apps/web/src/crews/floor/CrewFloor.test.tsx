// @vitest-environment happy-dom
// A crew's page with its solved puzzles laid out: what it asks, what it says of each, and that it falls
// back to the table and the list wherever the picture cannot be drawn. The canvas itself is a stand-in
// here (the lab behind `?demo=crew-floor` is where it is looked at).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrewTile, CrewTiles, TilePlace } from "@crossy/protocol";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CrewsRoute } from "../CrewsRoute";
import { CrewsDeskProvider } from "../desk";
import {
  crew,
  maya,
  person,
  puzzleOn,
  show,
  stubApi,
} from "../crews.test-util";
import type { Answers, Screen } from "../crews.test-util";
import { laid, tile } from "./floor.test-util";
import type { Looking, StageEvents } from "./stage";

const stage = vi.hoisted(() => ({
  events: null as StageEvents | null,
  places: [] as readonly TilePlace[],
  tiles: [] as readonly CrewTile[],
  calls: [] as string[],
  breaks: false,
}));
vi.mock("./canDraw", () => ({ canDraw: () => true, cannotDraw: vi.fn() }));
vi.mock("./look", () => ({ readLook: () => ({}) }));
vi.mock("./stage", () => ({
  Stage: class {
    sound = { set: (on: boolean) => void stage.calls.push(`sound ${on}`) };
    constructor(_: HTMLElement, events: StageEvents) {
      if (stage.breaks) throw new Error("no WebGL 2");
      stage.events = events;
    }
    lay(places: readonly TilePlace[], tiles: readonly CrewTile[]) {
      Object.assign(stage, { places, tiles });
    }
    closer(gameId: string | null) {
      stage.calls.push(`closer ${gameId}`);
    }
    ring(gameId: string | null) {
      stage.calls.push(`ring ${gameId}`);
    }
    animal(kind: string | null, hops = false) {
      stage.calls.push(`animal ${kind}${hops ? " hops" : ""}`);
    }
    turnTo(shown: number | null) {
      stage.calls.push(`turn ${shown}`);
    }
    dress = vi.fn();
    setTable = vi.fn();
    setStill = vi.fn();
    resize = vi.fn();
    dispose = vi.fn();
  },
}));

let open: Screen | null = null;
beforeEach(() => {
  Object.assign(stage, { events: null, tiles: [], calls: [], breaks: false });
  localStorage.clear();
});
afterEach(async () => {
  await open?.close();
  open = null;
  vi.unstubAllGlobals();
});

const went = { room: vi.fn() };
const SOLVED = "2026-12-22T19:41:00.000Z";
async function openCrew(
  tiles: Answers[string],
  it_ = crew({ lastSolvedAt: SOLVED }),
) {
  const identity = maya();
  const { slop, ...first } = { ...tile(), slop: null };
  const api = stubApi({
    "GET /crews": { json: { crews: [it_] } },
    "GET /crews/c1": {
      json: {
        crew: it_,
        link: "https://crossy.party/crew/AAAAAAAAAAAAAAAAAAAAAA",
        games: it_.lastSolvedAt === null ? [] : [{ ...first, slop }],
        nextBefore: null,
      },
    },
    "GET /crews/c1/tiles": tiles,
  });
  open = await show(
    <SidebarProvider>
      <CrewsDeskProvider
        identity={identity}
        apiBase="https://api.test"
        bearer={{
          getToken: () => Promise.resolve("t"),
          refresh: () => Promise.resolve(null),
        }}
        epoch="1"
      >
        <CrewsRoute
          crewId="c1"
          identity={identity}
          onCrew={vi.fn()}
          onKept={vi.fn()}
          onRoom={went.room}
          onWait={() => Promise.resolve(null)}
          onHome={vi.fn()}
          onStart={vi.fn()}
        />
      </CrewsDeskProvider>
    </SidebarProvider>,
  );
  // The picture is loaded on its own.
  await vi.waitFor(
    async () => {
      await open!.settle();
      if (stage.events === null && !stage.breaks && it_.lastSolvedAt !== null)
        throw new Error("not loaded yet");
    },
    { timeout: 15_000 },
  );
  await open.settle();
  await open.settle();
  await open.settle();
  return { screen: open, ...api };
}
const look = (one: Looking) => act(async () => stage.events!.look(one));
const words = () => document.querySelector(".crew-floor-words")?.textContent;

describe("a crew's solved puzzles laid out", () => {
  it("asks for every page, and says the newest puzzle until another is touched", async () => {
    const all = laid(3);
    const { calls } = await openCrew((_, asked) => ({
      json: (asked.get("before") === null
        ? { ...all, tiles: all.tiles.slice(0, 2), nextBefore: 2 }
        : { ...all, tiles: all.tiles.slice(2) }) satisfies CrewTiles,
    }));
    expect(calls.filter((c) => c === "GET /crews/c1/tiles")).toHaveLength(2);
    expect(stage.places).toHaveLength(3);
    expect(stage.tiles.map((t) => t.number)).toEqual([3, 2, 1]);
    expect(words()).toMatch(
      /^Second Breakfast.*2026.*, in 41 minutesYou and Theo/,
    );
  });

  it("a puzzle the reader had a seat in opens, and one they missed is only looked at", async () => {
    const { screen } = await openCrew({
      json: {
        ...laid(2),
        tiles: [
          tile({ gameId: "missed", number: 2, open: false, by: ["theo"] }),
          tile({ gameId: "mine", title: "Low Tide", number: 1 }),
        ],
      },
    });
    expect(words()).toContain("Second Breakfast");
    expect(words()).not.toContain("Open puzzle");
    expect(words()).toContain("Look closer");
    await look({
      tile: stage.tiles[1]!,
      placed: null,
      closer: false,
      kind: null,
      shown: null,
    });
    await screen.press("Open puzzle");
    expect(went.room).toHaveBeenLastCalledWith("mine");
  });

  it("says how far in while a puzzle is played, and what to do with one held up", async () => {
    const { screen } = await openCrew({ json: laid(1) });
    const one = stage.tiles[0]!;
    await look({
      tile: one,
      placed: 12,
      closer: false,
      kind: null,
      shown: null,
    });
    expect(words()).toContain(`12 of ${one.order.length} squares`);
    await look({
      tile: one,
      placed: null,
      closer: true,
      kind: null,
      shown: null,
    });
    await screen.press("Put the puzzle back");
    expect(stage.calls.at(-1)).toBe("closer null");
    expect(screen.find("How much of the puzzle is filled in")).toBeDefined();
  });

  it("counts the people who are not in the crew, and names none of them", async () => {
    await openCrew({
      json: { ...laid(1), tiles: [tile({ by: ["priya"], others: 2 })] },
    });
    expect(words()).toContain("Priya and 2 others");
  });

  it("has a button for each puzzle, said whole, one of them in the tab order", async () => {
    const { screen } = await openCrew({ json: laid(10) });
    const keys = [
      ...document.querySelectorAll<HTMLElement>(".crew-floor-keys button"),
    ];
    expect(keys).toHaveLength(10);
    expect(keys.filter((k) => k.tabIndex === 0)).toHaveLength(1);
    expect(keys[0]!.textContent).toMatch(/^Second Breakfast\..*You and Theo$/);
    await screen.press(keys[3]!);
    expect(stage.calls).toContain(`closer ${keys[3]!.dataset["puzzle"]}`);
  });

  it("has the list a press away, with the same way into a room", async () => {
    const { screen } = await openCrew({ json: laid(1) });
    expect(screen.text()).not.toContain("Solved puzzles");
    await screen.press("Show a list of solved puzzles");
    expect(document.querySelector("#crew-together")).not.toBeNull();
    await screen.press(document.querySelector<HTMLElement>("button.crew-row")!);
    expect(went.room).toHaveBeenLastCalledWith("g1");
  });

  it("keeps the way into a puzzle in progress, and each person's details", async () => {
    const { screen } = await openCrew(
      { json: laid(1) },
      crew({
        lastSolvedAt: SOLVED,
        on: [puzzleOn({ title: "Low Tide" })],
        people: [person("maya"), person("theo")],
      }),
    );
    expect(screen.text()).toContain("Low Tide");
    expect(screen.find("Join puzzle")).toBeDefined();
    await screen.press(/^TTheo/);
    expect(screen.text()).toContain("Joined");
  });

  describe("its animals and its table", () => {
    const tiles = [
      tile({
        gameId: "g3",
        number: 3,
        title: "Salt",
        lead: { kind: "closer", by: [1], cell: 0 },
      }),
      tile({
        gameId: "g2",
        number: 2,
        title: "Low Tide",
        lead: { kind: "sprinter", by: [0], cell: 3 },
      }),
      tile({
        number: 1,
        people: [{ userId: null, slot: 4 }],
        lead: { kind: "closer", by: [0], cell: 1 },
      }),
    ];
    const json = { ...laid(3), tiles };

    it("an animal says its title, whom it was for and the day", async () => {
      await openCrew({ json });
      const touch = (one: CrewTile, kind: string) =>
        look({ tile: one, placed: null, closer: false, kind, shown: null });
      await touch(stage.tiles[0]!, "closer");
      expect(words()).toMatch(/^The closerTheoSalt, .*2026/);
      // Somebody who has left is counted and not named.
      await touch(stage.tiles[2]!, "closer");
      expect(words()).toMatch(/^The closer1 otherSecond Breakfast, /);
    });

    it("the room's own moment is everyone's who was there", async () => {
      await openCrew({
        json: {
          ...laid(1),
          tiles: [tile({ lead: { kind: "wave", by: [], cell: null } })],
        },
      });
      await look({
        tile: stage.tiles[0]!,
        placed: null,
        closer: false,
        kind: "wave",
        shown: null,
      });
      expect(words()).toMatch(/^The conga lineYou and Theo/);
    });

    it("has a button for each kind, once, on the last puzzle that earned it", async () => {
      const { screen } = await openCrew({ json });
      const group = document.querySelectorAll(".crew-floor-keys")[1]!;
      const keys = [...group.querySelectorAll("button")];
      expect(keys.map((k) => k.textContent!.split(",")[0])).toEqual([
        "The closer. Theo. Salt",
        "The sprinter. You. Low Tide",
      ]);
      await screen.press(keys[1]!);
      expect(stage.calls).toContain("animal sprinter hops");
    });

    it("turned back it says the day, how many there were, and the newest then", async () => {
      await openCrew({ json });
      const night = (shown: number, one: CrewTile | null) =>
        look({ tile: one, placed: null, closer: false, kind: null, shown });
      await night(2, stage.tiles[1]!);
      expect(words()).toMatch(/2026.*2 puzzlesLow Tide was the newest\.$/);
      await night(3, stage.tiles[0]!);
      expect(words()).toBe("Today3 puzzles");
      await night(0, null);
      expect(words()).toBe("Before the first puzzle0 puzzles");
    });

    it("a title this build has never heard of leaves the puzzle as it is", async () => {
      await openCrew({
        json: {
          ...laid(1),
          tiles: [tile({ lead: { kind: "marathon", by: [0], cell: 0 } })],
        },
      });
      expect(document.querySelectorAll(".crew-floor-keys")).toHaveLength(1);
      expect(words()).toContain("Second Breakfast");
    });
  });

  it("no word on screen calls it a floor, a tile or a table", async () => {
    const { screen } = await openCrew({ json: laid(2) });
    await look({
      tile: stage.tiles[0]!,
      placed: null,
      closer: true,
      kind: null,
      shown: null,
    });
    expect(
      `${screen.text()} ${document.body.innerHTML.match(/aria-label="[^"]*"/g)?.join(" ")}`,
    ).not.toMatch(/\b(floor|tiles?|table)\b/i);
  });

  it("remembers that sound was asked for", async () => {
    const { screen } = await openCrew({ json: laid(1) });
    await screen.press("Sound");
    expect(stage.calls).toContain("sound true");
    expect(localStorage.getItem("crossy.crew.sound")).toBe("on");
  });
});

describe("where the picture cannot be drawn", () => {
  const classic = () =>
    document.querySelector(".crew-table") !== null &&
    document.querySelector("#crew-together") !== null &&
    document.querySelector(".crew-floor-stage") === null;

  it("a crew that has solved nothing has its table, and asks for no puzzles", async () => {
    const { calls } = await openCrew({ json: laid(0) }, crew());
    expect(document.querySelector(".crew-table")).not.toBeNull();
    expect(document.querySelector(".crew-floor-stage")).toBeNull();
    expect(calls).not.toContain("GET /crews/c1/tiles");
  });

  it("with no WebGL 2 the page is its table and the list", async () => {
    stage.breaks = true;
    await openCrew({ json: laid(1) });
    expect(classic()).toBe(true);
  });

  it("the same when the browser takes the canvas away, and when the puzzles do not come", async () => {
    await openCrew({ json: laid(1) });
    await act(async () => stage.events!.lost());
    expect(classic()).toBe(true);
    await open!.close();
    stage.events = null;
    await openCrew({ status: 500, json: {} });
    expect(classic()).toBe(true);
  });
});
