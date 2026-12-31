// @vitest-environment happy-dom
// A crew's page with its solved puzzles laid out: what it asks, what it says of each, and that it falls
// back to the table and the list wherever the picture cannot be drawn. The canvas itself is a stand-in
// here (the lab behind `?demo=crew-floor` is where it is looked at).
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrewStone, CrewTile, CrewTiles } from "@crossy/protocol";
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
import { hockeyOf } from "./hockey/keeps";
import type { HockeySeen } from "./hockey/rinkside";
import { isNewToMonths } from "./remember";
import type { Looking, StageEvents } from "./stage";

const stage = vi.hoisted(() => ({
  events: null as StageEvents | null,
  stones: [] as readonly CrewStone[],
  tiles: [] as readonly CrewTile[],
  calls: [] as string[],
  months: [] as readonly (number | null)[],
  breaks: false,
  made: 0,
}));
vi.mock("./canDraw", () => ({ canDraw: () => true, cannotDraw: vi.fn() }));
vi.mock("./look", () => ({ readLook: () => ({}) }));
vi.mock("./stage", () => ({
  Stage: class {
    constructor(_: HTMLElement, __: HTMLElement, events: StageEvents) {
      if (stage.breaks) throw new Error("no WebGL 2");
      stage.made += 1;
      stage.events = events;
    }
    lay(stones: readonly CrewStone[], tiles: readonly CrewTile[]) {
      Object.assign(stage, { stones, tiles });
    }
    private does =
      (what: string) =>
      (...with_: unknown[]) =>
        void stage.calls.push([what, ...with_].join(" "));
    setFull = this.does("full");
    closer = this.does("closer");
    ring = this.does("ring");
    animal = this.does("animal");
    turnTo = this.does("turn");
    showMonth = this.does("month");
    setMonths = (months: readonly (number | null)[]) =>
      void Object.assign(stage, { months });
    turnOver = this.does("over");
    play = this.does("play");
    playAll = this.does("play all");
    openNow = this.does("open");
    zoomBy = this.does("zoom");
    showAll = this.does("show all");
    setSound = (on: boolean) => stage.events!.sound(on);
    setHockey = this.does("hockey");
    playHockey = this.does("play hockey");
    hockey = {
      chooser: null as HTMLElement | null,
      players: ["closer", "sprinter", "ice-breaker", "can-opener"],
      leave: this.does("leave hockey"),
      menu: this.does("menu"),
      seat: this.does("seat"),
    };
    dress = vi.fn();
    setTable = vi.fn();
    setStill = vi.fn();
    resize = vi.fn();
    dispose = vi.fn();
  },
}));

let open: Screen | null = null;
beforeEach(() => {
  Object.assign(stage, {
    events: null,
    tiles: [],
    calls: [],
    breaks: false,
    made: 0,
  });
  localStorage.clear();
  hockeyOf("maya").forget();
});
afterEach(async () => {
  await open?.close();
  open = null;
  vi.unstubAllGlobals();
});

const went = { room: vi.fn(), laid: vi.fn() };
const SOLVED = "2026-12-22T19:41:00.000Z";
async function openCrew(
  tiles: Answers[string],
  it_ = crew({ lastSolvedAt: SOLVED }),
  full = true,
  /** The page's own list, where that is not the one puzzle. */
  solved?: () => readonly CrewTile[],
) {
  const identity = maya();
  const api = stubApi({
    "GET /crews": { json: { crews: [it_] } },
    "GET /crews/c1": () => ({
      json: {
        crew: it_,
        link: "https://crossy.party/crew/AAAAAAAAAAAAAAAAAAAAAA",
        games:
          it_.lastSolvedAt === null
            ? []
            : (solved?.() ?? [tile()]).map((one) => ({ ...one, slop: null })),
        nextBefore: null,
      },
    }),
    "GET /crews/c1/tiles": tiles,
  });
  /** The page, with the address deciding which of the two it is. */
  function Page() {
    const [laidNow, setLaid] = useState(full);
    return (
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
            laid={laidNow}
            identity={identity}
            onCrew={vi.fn()}
            onKept={vi.fn()}
            onLaid={(crewId, open_) => {
              went.laid(crewId, open_);
              setLaid(open_);
            }}
            onRoom={went.room}
            onWait={() => Promise.resolve(null)}
            onHome={vi.fn()}
            onStart={vi.fn()}
          />
        </CrewsDeskProvider>
      </SidebarProvider>
    );
  }
  open = await show(<Page />);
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
const NOW: Looking = {
  tile: null,
  placed: null,
  closer: false,
  kind: null,
  shown: null,
};
/** What the card says. What only keeps its size is not said. */
const words = () =>
  [...document.querySelectorAll(".crew-floor-plate-face > :is(h2, p)")]
    .map((line) => line.textContent)
    .join("");
const controls = () =>
  document.querySelector<HTMLElement>(".crew-floor-hands")!.textContent;

describe("a crew's solved puzzles laid out", () => {
  it("asks for every page, laying all of them with the first, and says the newest", async () => {
    const all = laid(3);
    const { calls } = await openCrew((_, asked) => ({
      json: (asked.get("before") === null
        ? { ...all, tiles: all.tiles.slice(0, 2), nextBefore: 2 }
        : { ...all, tiles: all.tiles.slice(2) }) satisfies CrewTiles,
    }));
    expect(calls.filter((c) => c === "GET /crews/c1/tiles")).toHaveLength(2);
    expect(stage.stones).toHaveLength(3);
    expect(stage.tiles.map((t) => t.number)).toEqual([3, 2, 1]);
    expect(words()).toMatch(/^Second Breakfast.*2026.*You and Theo/);
  });

  it("opens when it gives, and not before: pressed, the card says what pressing on would do", async () => {
    await openCrew({
      json: {
        ...laid(2),
        tiles: [
          tile({ gameId: "missed", number: 2, open: false, by: ["theo"] }),
          tile({ gameId: "mine", title: "Low Tide", number: 1 }),
        ],
      },
    });
    const [missed, mine] = stage.tiles;
    await look({ ...NOW, tile: missed!, closer: true });
    expect(controls()).not.toContain("Open puzzle");
    await act(async () => stage.events!.pressing("closed"));
    expect(words()).toContain("Only people who were there can open");
    await act(async () => stage.events!.pressing(null));
    await look({ ...NOW, tile: mine!, closer: true });
    expect(controls()).toContain("Open puzzle");
    await act(async () => stage.events!.pressing("opens"));
    expect(words()).toMatch(/^Low TideOpen puzzle/);
    expect(went.room).not.toHaveBeenCalled();
    await act(async () => stage.events!.open(mine!));
    expect(went.room).toHaveBeenLastCalledWith("mine");
  });

  it("says how far in while a puzzle is played, and when and in how long once it is up", async () => {
    await openCrew({ json: laid(1) });
    const one = stage.tiles[0]!;
    await look({ ...NOW, tile: one, placed: 12, closer: true });
    expect(words()).toContain(`12 of ${one.order.length} squares`);
    await look({ ...NOW, tile: one, closer: true });
    expect(words()).toMatch(/2026.*, in 41 minutes/);
  });

  it("counts the people who are not in the crew, and names none of them", async () => {
    await openCrew({
      json: { ...laid(1), tiles: [tile({ by: ["priya"], others: 2 })] },
    });
    expect(words()).toContain("Priya and 2 others");
  });

  it("the bell says what it did, and is a switch to whoever hears it", async () => {
    await openCrew({ json: laid(1) });
    const bell = document.querySelector("[role=switch]")!;
    expect([bell.textContent, bell.getAttribute("aria-checked")]).toEqual([
      "Sound",
      "false",
    ]);
    await act(async () => stage.events!.sound(true));
    expect(words()).toBe("Sound on");
    expect(bell.getAttribute("aria-checked")).toBe("true");
    await look({ ...NOW, tile: stage.tiles[0]! });
    expect(words()).toContain("Second Breakfast");
  });

  describe("one month of them in the light", () => {
    /** Three of October 2024, two of this month, and one whose page has not come. */
    const now = new Date();
    const months = async () => {
      const all = laid(6);
      await openCrew({
        json: {
          ...all,
          tiles: all.tiles
            .filter((one) => one.number !== 1)
            .map((one) => ({
              ...one,
              completedAt:
                one.number < 5
                  ? `2024-10-1${one.number}T12:00:00.000Z`
                  : now.toISOString(),
            })),
        },
      });
    };
    const slider = () =>
      [...document.querySelectorAll("label")]
        .find((label) => label.textContent === "Month in the light")
        ?.querySelector("input");
    const name = () => document.querySelector(".crew-floor-month")!;
    const month = (one: number | null) =>
      act(async () => stage.events!.month(one));

    it("is by name, large, for as long as that has the light, and seen once for good", async () => {
      await months();
      const [none, old] = stage.months;
      expect(none).toBeNull();
      expect(stage.months).toHaveLength(6);
      expect(new Set(stage.months).size).toBe(3);
      expect(name().hasAttribute("data-on")).toBe(false);
      await month(old!);
      expect(name().textContent).toBe("October 2024");
      expect(name().hasAttribute("data-on")).toBe(true);
      const leave = document.querySelector(".crew-floor-leave")!;
      expect(leave.hasAttribute("data-month")).toBe(true);
      await month(null);
      // The word goes with the light, and is not gone before that.
      expect(name().textContent).toBe("October 2024");
      expect(name().hasAttribute("data-on")).toBe(false);
      expect(leave.hasAttribute("data-month")).toBe(false);
      expect(isNewToMonths()).toBe(true);
      await act(async () => stage.events!.monthSeen());
      expect(isNewToMonths()).toBe(false);
    });

    it("is reached by a slider, each month said with how many puzzles", async () => {
      await months();
      const [, old, , , this_] = stage.months;
      const said = () => slider()!.getAttribute("aria-valuetext");
      expect([slider()!.value, slider()!.max]).toEqual(["2", "2"]);
      expect(said()).toBe("Every month");
      await act(async () => {
        const { set } = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!;
        set!.call(slider()!, "1");
        slider()!.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(stage.calls.at(-1)).toBe(`month ${this_}`);
      await month(this_!);
      const called = new Intl.DateTimeFormat(undefined, { month: "long" });
      expect(said()).toBe(`${called.format(now)}. 2 puzzles`);
      await month(old!);
      expect(slider()!.value).toBe("0");
      expect(said()).toBe("October 2024. 3 puzzles");
      await act(async () => {
        slider()!.focus();
        slider()!.blur();
      });
      expect(stage.calls.at(-1)).toBe("month ");
    });

    it("is not offered where every puzzle is of one month", async () => {
      await openCrew({ json: laid(3) });
      expect(slider()).toBeUndefined();
    });
  });

  describe("for a keyboard and a screen reader", () => {
    it("has a button for each puzzle, said whole, one of them in the tab order", async () => {
      const { screen } = await openCrew({ json: laid(10) });
      const keys = [
        ...document.querySelectorAll<HTMLElement>(".crew-floor-keys button"),
      ];
      expect(keys).toHaveLength(10);
      expect(keys.filter((k) => k.tabIndex === 0)).toHaveLength(1);
      expect(keys[0]!.textContent).toMatch(
        /^Second Breakfast\..*You and Theo\. No\. 10$/,
      );
      await screen.press(keys[3]!);
      expect(stage.calls).toContain(`closer ${keys[3]!.dataset["puzzle"]}`);
    });

    it("does everything a finger does to a puzzle that is up", async () => {
      const { screen } = await openCrew({ json: laid(1) });
      await look({ ...NOW, tile: stage.tiles[0]!, closer: true });
      await screen.press("Turn the puzzle over");
      await screen.press("Open puzzle");
      await screen.press("Put the puzzle back");
      expect(stage.calls.slice(-3)).toEqual(["over", "open", "closer "]);
      expect(controls()).toContain("How much of the puzzle is filled in");
    });

    it("and to all of them", async () => {
      const { screen } = await openCrew({ json: laid(3) });
      await screen.press("Play every puzzle");
      await screen.press("Zoom in");
      expect(controls()).not.toContain("Show all puzzles");
      await act(async () => stage.events!.near(true));
      await screen.press("Show all puzzles");
      expect(stage.calls.slice(-3)).toEqual([
        "play all",
        "zoom 1.6",
        "show all",
      ]);
      expect(controls()).toContain("Go back to an earlier puzzle");
    });
  });

  describe("in the crew's page", () => {
    it("is a picture, and a press gives it the whole screen and the way back", async () => {
      const { screen } = await openCrew({ json: laid(12) }, undefined, false);
      const it_ = document.querySelector("dialog")!;
      expect(it_.hasAttribute("data-full")).toBe(false);
      expect(it_.open).toBe(true);
      expect(document.querySelectorAll("dialog button")).toHaveLength(1);
      await screen.press("See all 12 puzzles");
      expect(went.laid).toHaveBeenLastCalledWith("c1", true);
      expect(it_.hasAttribute("data-full")).toBe(true);
      expect(stage.calls.at(-1)).toBe("full true");
      await screen.press("Back to Sunday crew");
      expect(went.laid).toHaveBeenLastCalledWith("c1", false);
      expect(it_.hasAttribute("data-full")).toBe(false);
      expect(it_.open).toBe(true);
      // It is the same canvas all along, with everything on it.
      expect(stage.made).toBe(1);
      expect(document.activeElement?.textContent).toContain("See all");
    });

    it("Escape puts back the puzzle that is up first, and then leaves", async () => {
      await openCrew({ json: laid(2) });
      const cancel = () =>
        act(
          async () =>
            void document
              .querySelector("dialog")!
              .dispatchEvent(new Event("cancel", { cancelable: true })),
        );
      await look({ ...NOW, tile: stage.tiles[0]!, closer: true });
      went.laid.mockClear();
      await cancel();
      expect(stage.calls.at(-1)).toBe("closer ");
      expect(went.laid).not.toHaveBeenCalled();
      await look({ ...NOW, tile: stage.tiles[0]! });
      await cancel();
      expect(went.laid).toHaveBeenLastCalledWith("c1", false);
    });
  });

  it("has the list a press away, in the place of the row, with the same way into a room", async () => {
    const { screen } = await openCrew({ json: laid(1) }, undefined, false);
    expect(document.querySelector(".crew-rows")).toBeNull();
    // One or two are all in the row already.
    await screen.press("Show details");
    expect(document.querySelector(".crew-strip-row")).toBeNull();
    await screen.press(document.querySelector<HTMLElement>("button.crew-row")!);
    expect(went.room).toHaveBeenLastCalledWith("g1");
    await screen.press("Hide the list");
    expect(document.querySelector(".crew-rows")).toBeNull();
    expect(document.querySelector(".crew-strip-row")).not.toBeNull();
  });

  describe("the latest of them in a row", () => {
    const day = (n: number) => `2026-12-${n}T20:00:00.000Z`;
    const three = [
      tile({ gameId: "c", number: 3, title: "Salt", completedAt: day(22) }),
      tile({
        ...{ gameId: "b", number: 2, title: "Low Tide", by: ["theo"] },
        ...{ completedAt: day(21), open: false },
      }),
      tile({ gameId: "a", number: 1, title: null, completedAt: day(20) }),
    ];
    const json = { ...laid(3), tiles: three };
    const covers = () => [
      ...document.querySelectorAll<HTMLElement>(".crew-strip-row .crew-cover"),
    ];
    const says = () => covers().map((one) => one.textContent);
    const inPage = (solved: () => readonly CrewTile[] = () => three) =>
      openCrew(
        () => ({ json: { ...json, tiles: solved() } }),
        undefined,
        false,
        solved,
      );

    it("are the last solved first, each with its name, its night and who was there, from what the floor reads", async () => {
      const { calls } = await inPage();
      expect(says()).toEqual([
        expect.stringMatching(/^Salt\. .+\. Solved by You and Theo$/),
        expect.stringMatching(/^Low Tide\. .+\. Solved by Theo$/),
        expect.stringMatching(
          /^7 × 7 crossword\. .+\. Solved by You and Theo$/,
        ),
      ]);
      expect(calls.filter((c) => c === "GET /crews/c1/tiles")).toHaveLength(1);
      expect(covers().filter((one) => one.tabIndex === 0)).toHaveLength(1);
    });

    it("a press takes one up on the whole screen, one the reader missed too, and the way back is to it", async () => {
      const { screen } = await inPage();
      expect(stage.calls.join()).not.toContain("closer");
      await screen.press(covers()[1]!);
      expect(went.laid).toHaveBeenLastCalledWith("c1", true);
      expect(stage.calls.slice(-2)).toEqual(["full true", "closer b"]);
      await screen.press("Back to Sunday crew");
      expect(document.activeElement).toBe(covers()[1]);
      // The other way in takes none up.
      stage.calls.length = 0;
      await screen.press(/^See all/);
      expect(stage.calls).toEqual(["full true"]);
      await screen.press("Back to Sunday crew");
      expect(document.activeElement?.textContent).toContain("See all");
      await screen.press(covers()[1]!);
      expect(stage.calls.at(-1)).toBe("closer b");
    });

    it("one whose colours have not come is taken up when they do, and once", async () => {
      let has = three.slice(1);
      let listed = three;
      const { screen } = await openCrew(
        () => ({ json: { ...json, tiles: has } }),
        undefined,
        false,
        () => listed,
      );
      const ups = () => stage.calls.filter((one) => one.startsWith("closer"));
      const readAgain = async () => {
        await act(async () => void window.dispatchEvent(new Event("focus")));
        await screen.settle();
      };
      await screen.press(covers()[0]!);
      expect(ups()).toEqual([]);
      has = three;
      listed = [...three, tile({ gameId: "z", completedAt: day(10) })];
      await readAgain();
      expect(ups()).toEqual(["closer c"]);
      listed = three;
      await readAgain();
      expect(ups()).toEqual(["closer c"]);
    });

    it("the arrow keys go from one to the next", async () => {
      await inPage();
      const key = (name: string) =>
        act(
          async () =>
            void document.activeElement!.dispatchEvent(
              new KeyboardEvent("keydown", { key: name, bubbles: true }),
            ),
        );
      await act(async () => covers()[0]!.focus());
      const on = () => covers().indexOf(document.activeElement as HTMLElement);
      await key("ArrowRight");
      expect(on()).toBe(1);
      await key("End");
      expect(on()).toBe(2);
      await key("ArrowRight");
      expect(on()).toBe(2);
      await key("Home");
      expect(on()).toBe(0);
      expect(covers()[0]!.tabIndex).toBe(0);
    });

    it("marks what was solved since the reader was last here, until they have left, and nothing on a first visit", async () => {
      const news = () => covers().map((one) => /New$/.test(one.textContent!));
      await inPage(() => three.slice(1));
      expect(news()).toEqual([false, false]);
      await open!.close();
      stage.events = null;
      const { screen } = await inPage();
      expect(news()).toEqual([true, false, false]);
      // Into the whole screen and back is the same visit.
      await screen.press(covers()[0]!);
      await screen.press("Back to Sunday crew");
      expect(news()).toEqual([true, false, false]);
      await open!.close();
      stage.events = null;
      await inPage();
      expect(news()).toEqual([false, false, false]);
    });

    it("has its names before the puzzles' colours have come", async () => {
      await openCrew({ json: laid(0) }, undefined, false, () => three);
      expect(says()).toHaveLength(3);
      expect(document.querySelectorAll(".crew-cover canvas")).toHaveLength(0);
    });
  });

  it("keeps the way into a puzzle in progress, and each person's details", async () => {
    const { screen } = await openCrew(
      { json: laid(1) },
      crew({
        lastSolvedAt: SOLVED,
        on: [puzzleOn({ title: "Low Tide" })],
        people: [person("maya"), person("theo")],
      }),
      false,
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
        look({ ...NOW, tile: one, kind });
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
      await look({ ...NOW, tile: stage.tiles[0]!, kind: "wave" });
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
      expect(stage.calls).toContain("animal sprinter true");
    });

    it("turned back it says the day, how many there were, and the newest then", async () => {
      await openCrew({ json });
      const night = (shown: number, one: CrewTile | null) =>
        look({ ...NOW, tile: one, shown });
      await night(2, stage.tiles[1]!);
      expect(words()).toMatch(/2026.*2 puzzlesLow Tide was the newest\.$/);
      await night(3, stage.tiles[0]!);
      expect(words()).toBe("Today3 puzzlesTurn the rim to go back.");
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
    await look({ ...NOW, tile: stage.tiles[0]!, closer: true });
    expect(
      `${screen.text()} ${document.body.innerHTML.match(/aria-label="[^"]*"/g)?.join(" ")}`,
    ).not.toMatch(/\b(floor|tiles?|table)\b/i);
  });

  it("remembers that sound was asked for", async () => {
    const { screen } = await openCrew({ json: laid(1) });
    await screen.press("Sound");
    expect(localStorage.getItem("crossy.crew.sound")).toBe("on");
  });
});

describe("air hockey on them", () => {
  const SEEN: HockeySeen = {
    kind: "sprinter",
    score: { mine: 0, theirs: 0 },
    hasWon: null,
    aside: 220,
  };
  const see = (seen: HockeySeen | null) =>
    act(async () => stage.events!.hockey(seen));
  const rows = () =>
    [...document.querySelectorAll(".crew-item")].map((row) =>
      row.textContent!.trim(),
    );
  const status = () => document.querySelector("[role=status]")?.textContent;
  const escape = async () => {
    const e = new KeyboardEvent("keydown", {
      ...{ key: "Escape", bubbles: true, cancelable: true },
    });
    await act(async () => {
      document.querySelector("dialog")!.dispatchEvent(e);
    });
    return e.defaultPrevented;
  };

  it("is nowhere in the crew's page until the mallets are found, and then plays from there, or is turned off", async () => {
    const { screen } = await openCrew({ json: laid(2) }, undefined, false);
    expect(rows().join()).not.toContain("hockey");
    await act(async () => stage.events!.found());
    expect(rows()).toEqual(
      expect.arrayContaining(["Air hockey", "Turn off air hockey"]),
    );
    await screen.press("Air hockey");
    expect(went.laid).toHaveBeenLastCalledWith("c1", true);
    expect(stage.calls).toContain("play hockey");
    await screen.press("Turn off air hockey");
    expect(rows().filter((row) => row.includes("hockey"))).toEqual([
      "Turn on air hockey",
    ]);
    expect(stage.calls.at(-1)).toBe("hockey false true");
  });

  it("is with the keyboard's controls from the start, with what a keyboard can do of it, and gone once it is off", async () => {
    const { screen } = await openCrew({ json: laid(2) });
    expect(controls()).toContain("Air hockey");
    expect(controls()).toContain("but not play");
    await screen.press("Air hockey");
    expect(stage.calls).toContain("play hockey");
    await act(async () => hockeyOf("maya").turn(false));
    expect(controls()).not.toContain("Air hockey");
  });

  it("says the score at each goal, and all else on the screen is away while it is on", async () => {
    await openCrew({ json: laid(2) });
    await see(SEEN);
    expect(document.querySelector("[hidden] .crew-floor-leave")).not.toBeNull();
    await see({ ...SEEN, score: { mine: 1, theirs: 0 } });
    expect(status()).toBe("You 1, Hare 0");
    await see(null);
    expect(document.querySelector(".crew-floor-rink")).toBeNull();
    expect(document.querySelector("[hidden] .crew-floor-leave")).toBeNull();
  });

  it("has the focus on its way out for whoever began it by a button, and on none of that for a mouse on the puzzles", async () => {
    await openCrew({ json: laid(2) });
    const start = [...document.querySelectorAll("button")].find(
      (one) => one.textContent === "Air hockey",
    )!;
    await act(async () => start.focus());
    await see(SEEN);
    expect(document.activeElement?.textContent).toBe("Leave");
    await see(null);
    expect(document.activeElement?.tagName).toBe("DIALOG");
    const last = (what: string) =>
      act(async () => void document.dispatchEvent(new Event(what)));
    await last("pointerdown");
    await see(SEEN);
    expect(document.activeElement?.tagName).toBe("DIALOG");
    await see(null);
    await last("keydown");
    await see(SEEN);
    expect(document.activeElement?.textContent).toBe("Leave");
  });

  it("is left by its button and by Escape, and the next Escape leaves the puzzles", async () => {
    const { screen } = await openCrew({ json: laid(2) });
    await see(SEEN);
    await screen.press("Leave air hockey");
    expect(stage.calls.at(-1)).toBe("leave hockey");
    stage.calls.length = 0;
    expect(await escape()).toBe(true);
    expect(stage.calls).toEqual(["leave hockey"]);
    await see(null);
    expect(await escape()).toBe(false);
  });

  it("goes on with this crew's match and no other's, and is written down for whoever is here", async () => {
    await openCrew({ json: laid(2) });
    const match = { from: "the stage" } as never;
    stage.events!.keep({ kind: "closer", match });
    expect(stage.events!.stopped()).toEqual({ kind: "closer", match });
    expect(hockeyOf("maya").stopped("another")).toBeNull();
    stage.events!.ended({ mine: 5, theirs: 2 }, "closer");
    expect(hockeyOf("maya").results).toMatchObject([
      { crewId: "c1", kind: "closer", score: { mine: 5, theirs: 2 } },
    ]);
  });
});

describe("where the picture cannot be drawn", () => {
  const classic = () =>
    document.querySelector(".crew-table") !== null &&
    document.querySelector(".crew-strip-row") !== null &&
    document.querySelector(".crew-floor-stage") === null;

  it("a crew that has solved nothing has its table, and asks for no puzzles", async () => {
    const { calls } = await openCrew({ json: laid(0) }, crew());
    expect(document.querySelector(".crew-table")).not.toBeNull();
    expect(document.querySelector(".crew-floor-stage")).toBeNull();
    expect(calls).not.toContain("GET /crews/c1/tiles");
  });

  it("a press goes into the room, as in the list, and one the reader missed is no way in", async () => {
    stage.breaks = true;
    const missed = tile({ gameId: "b", title: "Low Tide", open: false });
    const mine = tile({ gameId: "a", title: "Salt" });
    const { screen } = await openCrew(
      { json: { ...laid(2), tiles: [missed, mine] } },
      undefined,
      false,
      () => [missed, mine],
    );
    expect(document.querySelectorAll(".crew-cover")).toHaveLength(2);
    expect(screen.find(/^Low Tide/)).toBeUndefined();
    await screen.press(/^Salt/);
    expect(went.room).toHaveBeenLastCalledWith("a");
  });

  it("with no WebGL 2 the page is its table and the row", async () => {
    stage.breaks = true;
    await openCrew({ json: laid(1) });
    expect(classic()).toBe(true);
  });

  it("the same where the server does not say where they lie", async () => {
    await openCrew({ json: { ...laid(2), stones: null } });
    expect(classic()).toBe(true);
  });

  it("the same when the browser takes the canvas away, and when the puzzles do not come", async () => {
    await openCrew({ json: laid(1) });
    await act(async () => stage.events!.lost());
    expect(classic()).toBe(true);
    await open!.close();
    stage.events = null;
    went.laid.mockClear();
    await openCrew({ status: 500, json: {} });
    expect(classic()).toBe(true);
    // Its own address leads to the crew's page then.
    expect(went.laid).toHaveBeenLastCalledWith("c1", false);
  });
});
