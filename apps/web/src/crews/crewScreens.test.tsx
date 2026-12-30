// @vitest-environment happy-dom
// A crew's page, home's crews and the sidebar's, against the API's own answers (PROTOCOL.md section
// 12d): what each asks, what each says, and what each leaves unsaid.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Crew, CrewPuzzleSolved } from "@crossy/protocol";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Identity } from "../identity";
import { CrewsRoute } from "./CrewsRoute";
import { CrewsDeskProvider, useCrewsDesk } from "./desk";
import { emptyClosed } from "./emptyCard";
import { HomeCrews, crewLine } from "./HomeCrews";
import { SidebarCrews } from "./SidebarCrews";
import { crewPageLine } from "./CrewScreen";
import {
  MAYA,
  beingMade,
  crew,
  maya,
  person,
  puzzleOn,
  show,
  stubApi,
} from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";

let open: Screen | null = null;
afterEach(async () => {
  await open?.close();
  open = null;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const LINK = "https://crossy.party/crew/Zk3_9-abcdefghijklmnop";
const pageOf = (it: Crew, games: CrewPuzzleSolved[] = []) => ({
  json: { crew: it, link: LINK, games, nextBefore: null },
});
const bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const under = (identity: Identity, node: React.ReactNode) => (
  <SidebarProvider>
    <CrewsDeskProvider
      identity={identity}
      apiBase="https://api.test"
      bearer={bearer}
      epoch="1"
    >
      <TooltipProvider>{node}</TooltipProvider>
    </CrewsDeskProvider>
  </SidebarProvider>
);
const went = {
  crew: vi.fn(),
  room: vi.fn(),
  home: vi.fn(),
  wait: vi.fn((): Promise<string | null> => Promise.resolve(null)),
};
const page = (identity = maya()) =>
  under(
    identity,
    <CrewsRoute
      crewId="c1"
      laid={false}
      identity={identity}
      onCrew={went.crew}
      onRoom={went.room}
      onHome={went.home}
      onKept={vi.fn()}
      onLaid={vi.fn()}
      onWait={went.wait}
      onStart={vi.fn()}
    />,
  );
async function openCrew(it: Crew, more: Answers = {}) {
  const api = stubApi({
    "GET /crews": { json: { crews: [it] } },
    "GET /crews/c1": pageOf(it),
    ...more,
  });
  open = await show(page());
  return { screen: open, ...api };
}

describe("with the crews feature off", () => {
  it("asks the server nothing about crews, and draws nothing of them", async () => {
    const { calls } = stubApi({});
    function Home() {
      const desk = useCrewsDesk();
      return desk === null ? null : (
        <HomeCrews desk={desk} onOpen={vi.fn()} onAll={vi.fn()} />
      );
    }
    open = await show(
      under(
        maya([]),
        <>
          <Home />
          <SidebarCrews
            activeCrewId={null}
            allActive={false}
            onOpen={vi.fn()}
            onAll={vi.fn()}
          />
        </>,
      ),
    );
    expect(open.text()).toBe("");
    expect(calls).toEqual([]);
  });

  it("says a crew's page is not here, and still asks nothing", async () => {
    const { calls } = stubApi({});
    open = await show(page(maya([])));
    expect(open.text()).toContain("Crew not found.");
    expect(calls).toEqual([]);
  });
});

describe("the line under a crew's name", () => {
  it("leaves out who is in the room when nobody could find out: null is not nobody", () => {
    const line = crewPageLine(crew({ on: [puzzleOn({ here: null })] }), MAYA);
    expect(line).toBe("Second Breakfast is in progress.");
  });

  it("names who is there, and never the reader", () => {
    const on = (here: string[]) =>
      crewPageLine(crew({ on: [puzzleOn({ here })] }), MAYA);
    expect(on([MAYA, "theo"])).toBe("Theo is solving Second Breakfast.");
    expect(on(["theo", "priya"])).toBe(
      "Theo and Priya are solving Second Breakfast.",
    );
    expect(on([MAYA])).toBe("Second Breakfast is in progress.");
  });

  it("says who has been asked, and not whether they have looked", () => {
    const asked = person("oskar", { asked: true, joinedAt: null });
    expect(crewPageLine(crew({ people: [person(MAYA), asked] }), MAYA)).toBe(
      "Oskar has been invited.",
    );
  });
});

describe("a crew's page", () => {
  it("draws a chair for each person: pulled up only for someone in the room", async () => {
    const { screen } = await openCrew(crew({ on: [puzzleOn()] }));
    const chairs = [...screen.host.querySelectorAll("[data-chair]")].map(
      (chair) => chair.getAttribute("data-chair"),
    );
    // Round from the reader at the foot.
    expect(chairs).toEqual(["back", "up", "back"]);
    expect(screen.text()).toContain("solving now");
  });

  it("draws every chair at rest when the server does not know who is there", async () => {
    const { screen } = await openCrew(crew({ on: [puzzleOn({ here: null })] }));
    expect(screen.host.querySelector('[data-chair="back"]')).toBeNull();
    expect(screen.text()).not.toContain("solving now");
  });

  it("puts the reader in the puzzle, and says so when it is over instead", async () => {
    const { screen } = await openCrew(crew({ on: [puzzleOn()] }), {
      "POST /crews/c1/games/g1/join": {
        status: 409,
        json: { error: "GAME_ENDED", message: "", how: "solved" },
      },
    });
    await screen.press("Join puzzle");
    expect(screen.text()).toContain("The puzzle is already solved.");
    expect(went.room).not.toHaveBeenCalled();
  });

  it("lists the puzzles being made, each with the way into its waiting room", async () => {
    const it = crew({
      making: [
        beingMade({ words: "a pigeon's five year plan" }),
        beingMade({
          waitingRoomId: "mine",
          askedBy: MAYA,
          size: 9,
          level: "hard",
          inRoom: true,
        }),
      ],
    });
    const { screen: page } = await openCrew(it, {
      "POST /crews/c1/slop/room/join": { json: { waitingRoomId: "room" } },
    });
    const rows = [...page.host.querySelectorAll(".crew-making")].map((row) =>
      row.textContent!.replace(/\s+/g, " "),
    );
    expect(page.text()).toContain("Being made");
    expect(rows[0]).toContain("Theo is making a puzzle");
    expect(rows[0]).toContain(
      "15 × 15, Medium. About “a pigeon’s five year plan”.",
    );
    expect(rows[1]).toContain("You’re making a puzzle");
    expect(rows[1]).toContain("9 × 9, Hard.");
    await page.press("Join puzzle");
    expect(went.wait).toHaveBeenLastCalledWith("room");
    // Somebody who is in it already asks for nothing.
    await page.press("Open puzzle");
    expect(went.wait).toHaveBeenLastCalledWith("mine");
  });

  it("goes to the game of a puzzle that has landed since, and says when none was made", async () => {
    const { screen: page } = await openCrew(crew({ making: [beingMade()] }), {
      "POST /crews/c1/slop/room/join": {
        json: { gameId: "g7", role: "solver" },
      },
    });
    await page.press("Join puzzle");
    expect(went.room).toHaveBeenLastCalledWith("g7");
    await page.close();
    for (const refusal of [
      {
        status: 409,
        json: { error: "SLOP_OVER", message: "", how: "neverMade" },
      },
      { status: 404, json: { error: "SLOP_NOT_FOUND", message: "" } },
    ]) {
      const { screen: page } = await openCrew(crew({ making: [beingMade()] }), {
        "POST /crews/c1/slop/room/join": refusal,
      });
      await page.press("Join puzzle");
      expect(document.querySelector("[role=alert]")?.textContent).toBe(
        "The puzzle was never made.",
      );
      await page.close();
    }
    open = null;
  });

  it("calls a crew nobody named by its other people, and saves no such name", async () => {
    let saved: unknown;
    const unnamed = crew({ name: null });
    const { screen } = await openCrew(unnamed, {
      "PATCH /crews/c1": (body) => {
        saved = body;
        return { json: { crew: unnamed } };
      },
    });
    expect(screen.host.querySelector("h1")?.textContent).toBe("Theo and Priya");
    await screen.press("Name crew");
    const field = screen.find("Crew name") as HTMLInputElement;
    expect(field.value).toBe("");
    await screen.press("Save name");
    expect(saved).toBeUndefined();
  });

  it("offers to remove a person only to whoever has been in longest", async () => {
    const { screen } = await openCrew(crew());
    await screen.press("About Theo");
    expect(screen.find("Remove from crew…")).toBeDefined();
    await screen.close();
    open = null;
    const other = await openCrew(crew({ canRemove: "theo", madeBy: "theo" }));
    await other.screen.press("About Priya");
    expect(other.screen.text()).toContain("Joined");
    expect(other.screen.find("Remove from crew…")).toBeUndefined();
  });

  it("lets whoever added a person withdraw the invitation, and not whoever made the crew", async () => {
    const oskar = person("oskar", { asked: true, joinedAt: null });
    const people = [person("theo"), person(MAYA), oskar];
    // Theo has been in longest and may always. Maya may when she asked.
    const theirs = { people, canRemove: "theo" };
    const { screen } = await openCrew(
      crew({ ...theirs, you: { invitations: "on", asked: ["oskar"] } }),
    );
    await screen.press("About Oskar");
    expect(screen.find("Withdraw invitation…")).toBeDefined();
    await screen.close();
    open = null;
    const other = await openCrew(crew({ ...theirs, madeBy: MAYA }));
    await other.screen.press("About Oskar");
    expect(other.screen.find("Withdraw invitation…")).toBeUndefined();
  });

  it("takes a question back after asking, by the route that removes", async () => {
    const oskar = person("oskar", { asked: true, joinedAt: null });
    const { screen, calls } = await openCrew(
      crew({ people: [person(MAYA), person("theo"), oskar] }),
      { "DELETE /crews/c1/people/oskar": { status: 204 } },
    );
    await screen.press("About Oskar");
    await screen.press("Withdraw invitation…");
    expect(screen.text()).toContain("Withdraw the invitation to Oskar?");
    expect(calls).not.toContain("DELETE /crews/c1/people/oskar");
    await screen.press("Withdraw invitation");
    expect(calls).toContain("DELETE /crews/c1/people/oskar");
  });

  it("turns invitations back on for a crew that went quiet, and puts the switch back when refused", async () => {
    const quiet = crew({ you: { invitations: "quiet", asked: [] } });
    const { screen } = await openCrew(quiet, {
      "PATCH /crews/c1/me": { status: 500, json: {} },
    });
    const toggle = screen.host.querySelector<HTMLElement>('[role="switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.text()).toContain("you missed three puzzles in a row");
    await screen.press(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.text()).toContain("Couldn’t reach Crossy");
  });

  it("INV-6: a puzzle solved without the reader is a row and not a way in", async () => {
    const solved = (gameId: string, title: string, over: boolean) => ({
      gameId,
      title,
      rows: 1,
      cols: 3,
      mask: ["..#"],
      seconds: 2460,
      by: ["theo"],
      others: 1,
      open: over,
      completedAt: "2026-12-20T10:00:00.000Z",
      slop: null,
      canRemovePuzzle: false,
    });
    const { screen } = await openCrew(crew(), {
      "GET /crews/c1": pageOf(crew(), [
        solved("g2", "Loose Change", false),
        solved("g3", "Small Hours", true),
      ]),
    });
    expect(screen.find(/Loose Change/)).toBeUndefined();
    expect(screen.find(/Small Hours/)).toBeDefined();
    await screen.press("Show details");
    expect(screen.find(/Loose Change/)).toBeUndefined();
    expect(screen.find(/Small Hours/)).toBeDefined();
    expect(screen.text()).toContain("in 41 minutes");
    expect(
      screen.host.querySelector('[role="img"]')?.getAttribute("aria-label"),
    ).toBe("Solved by Theo and 1 other");
  });

  it("a solved puzzle can be taken out by somebody who may, which asks first and takes it off the list", async () => {
    const solved = (gameId: string, title: string, may: boolean) => ({
      gameId,
      title,
      rows: 1,
      cols: 3,
      mask: ["..#"],
      seconds: 60,
      by: ["maya", "theo"],
      others: 0,
      open: true,
      completedAt: "2026-12-20T10:00:00.000Z",
      slop: null,
      canRemovePuzzle: may,
    });
    let out = false;
    const { screen, calls } = await openCrew(crew({ name: null }), {
      "GET /crews/c1": () =>
        pageOf(crew({ name: null }), [
          ...(out ? [] : [solved("g2", "Loose Change", true)]),
          solved("g3", "Small Hours", false),
        ]),
      "DELETE /crews/c1/games/g2": () => {
        out = true;
        return { status: 204 };
      },
    });
    await screen.press("Show details");
    expect(screen.find("Remove Small Hours from crew…")).toBeUndefined();
    await screen.press("Remove Loose Change from crew…");
    expect(screen.text()).toContain(
      "Remove Loose Change from your crew with Theo and Priya?",
    );
    expect(calls).not.toContain("DELETE /crews/c1/games/g2");
    await screen.press("Remove puzzle");
    expect(calls).toContain("DELETE /crews/c1/games/g2");
    expect(screen.find(/Loose Change/)).toBeUndefined();
    expect(screen.find(/Small Hours/)).toBeDefined();
  });

  it("says the crew is not here for one the reader is not in", async () => {
    stubApi({
      "GET /crews": { json: { crews: [] } },
      "GET /crews/c1": {
        status: 404,
        json: { error: "CREW_NOT_FOUND", message: "" },
      },
    });
    open = await show(page());
    expect(open.text()).toContain("Crew not found.");
  });
});

describe("home and the sidebar", () => {
  const lists = (crews: Crew[], more: Answers = {}) => {
    const api = stubApi({ "GET /crews": { json: { crews } }, ...more });
    function Both() {
      const desk = useCrewsDesk()!;
      return (
        <>
          <HomeCrews desk={desk} onOpen={went.crew} onAll={vi.fn()} />
          <aside>
            <SidebarCrews
              activeCrewId={null}
              allActive={false}
              onOpen={vi.fn()}
              onAll={vi.fn()}
            />
          </aside>
        </>
      );
    }
    return { api, shown: show(under(maya(), <Both />)) };
  };

  it("show six crews, then All crews", async () => {
    const eight = Array.from({ length: 8 }, (_, i) =>
      crew({ crewId: `c${i}`, name: `Crew ${i}` }),
    );
    open = await lists(eight).shown;
    expect(open.host.querySelectorAll(".crew-card")).toHaveLength(6);
    const aside = open.host.querySelector("aside")!;
    expect(aside.querySelectorAll("li")).toHaveLength(7);
    expect(aside.textContent).toContain("All crews");
    expect(open.text()).not.toContain("Crew 6");
  });

  it("open the page of a new crew, and ask the server for nothing", async () => {
    const { shown, api } = lists([]);
    open = await shown;
    expect(open.text()).toContain("Make a crew for the people you solve with");
    const before = api.calls.length;
    await open.press("New crew");
    expect(went.crew).toHaveBeenCalledWith("new");
    expect(api.calls).toHaveLength(before);
  });

  it("say that a crew's puzzle is being made, and by whom, before anything else about the crew", () => {
    const line = (it: Crew) => crewLine(it, MAYA, new Date());
    expect(line(crew({ making: [beingMade()] }))).toBe(
      "Theo is making a puzzle",
    );
    expect(line(crew({ making: [beingMade({ askedBy: MAYA })] }))).toBe(
      "You’re making a puzzle",
    );
    const both = { making: [beingMade()], on: [puzzleOn()] };
    expect(line(crew(both))).toBe("Theo is making a puzzle");
    expect(line(crew({ on: [puzzleOn()] }))).toBe("Solving Second Breakfast");
  });

  it("put away what a crew is, for good and for this account, and leave the way to make one", async () => {
    window.localStorage.clear();
    const about = "Make a crew for the people you solve with";
    open = await lists([]).shown;
    await open.press("Close message");
    expect(open.text()).not.toContain(about);
    expect(document.activeElement?.textContent).toBe("New crew");
    await open.close();
    open = await lists([]).shown;
    expect(open.text()).not.toContain(about);
    expect(open.find("New crew")).toBeDefined();
    await open.close();

    // The page that lists every crew still says so, and somebody else on this browser reads it at home.
    const list = maya();
    open = await show(
      under(
        list,
        <CrewsRoute
          crewId={undefined}
          laid={false}
          identity={list}
          onCrew={went.crew}
          onRoom={went.room}
          onHome={went.home}
          onKept={vi.fn()}
          onLaid={vi.fn()}
          onWait={vi.fn()}
          onStart={vi.fn()}
        />,
      ),
    );
    expect(open.text()).toContain(about);
    expect(open.find("Close message")).toBeUndefined();
    expect(emptyClosed("theo")).toBe(false);
  });
});
