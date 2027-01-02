// @vitest-environment happy-dom
// The reader's crews in Share this room while the puzzle is being solved (PROTOCOL.md section 12d, "Inviting a
// crew midway"): what a person reads, what the server is asked, and what is said once the panel has been put
// away. Which crews are offered is vectors/crews/inviting.json, and when the server hears is inviting.test.ts.
import { act, useState } from "react";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { waitFor } from "@crossy/waits";
import type { Crew, RoomCrew } from "@crossy/protocol";
import { dismissToasts, Toaster } from "@/components/ui/sonner";
import { SharePanel } from "../ui/GameToolbar";
import { crew, maya, person, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";
import { CrewsDeskProvider } from "./desk";
import { useInviteCrew } from "./InviteCrew";
import type { RoomToInviteTo } from "./InviteCrew";
import { useRoomCrew } from "./useRoomCrew";

let page: Screen | null = null;
beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await act(async () => dismissToasts());
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});
afterAll(() => new Promise<void>((done) => setTimeout(done, 250)));

const sunday = (more: Partial<Crew> = {}): Crew =>
  crew({
    people: ["maya", "theo", "priya", "sam", "lena"].map((id) => person(id)),
    ...more,
  });
const office = crew({
  crewId: "c2",
  name: "Office crew",
  people: [person("maya"), person("ines")],
});
const has = (one: Crew, canRemovePuzzle = true): RoomCrew => ({
  crewId: one.crewId,
  name: one.name,
  people: one.people,
  canRemovePuzzle,
});
const INVITE = "POST /crews/c1/games/g0/invite";
const BODY = "Anyone in the crew can join until the puzzle is solved.";

const bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
let setPanel: (open: boolean) => void;
let setOver: (over: boolean) => void;
function Room({
  first,
  people,
}: {
  first: RoomCrew | null;
  people: RoomToInviteTo["people"];
}) {
  const [open, setOpen] = useState(true);
  const [over, setIsOver] = useState(false);
  setPanel = setOpen;
  setOver = setIsOver;
  const crewOf = useRoomCrew({
    apiBase: "https://api.test",
    bearer,
    gameId: "g0",
    first: { crew: first, members: [] },
    firstIsOver: false,
    over: false,
  });
  const { share, dialog } = useInviteCrew({
    room: {
      gameId: "g0",
      puzzle: "Tuesday Mini",
      people,
      crew: crewOf.crew,
      over,
    },
    you: "maya",
    apiBase: "https://api.test",
    bearer,
    onCrewIs: crewOf.crewIs,
    readRoom: crewOf.readAgain,
  });
  return (
    <>
      {open && (
        <div data-panel>
          <SharePanel
            shareUrl="https://crossy.ing/ABCD2345"
            inviteCode="ABCD2345"
            crews={share}
          />
        </div>
      )}
      {dialog}
    </>
  );
}

async function open(
  crews: Crew[],
  more: Answers = {},
  {
    crew: first = null,
    people = [
      { userId: "maya", role: "host" },
      { userId: "theo", role: "solver" },
    ],
  }: Partial<Pick<RoomToInviteTo, "crew" | "people">> = {},
) {
  // What the room says when it is read again, which is what the presses have made of it.
  let now = first;
  const { calls } = stubApi({
    "GET /crews": { json: { crews } },
    "GET /games/g0": () => ({ json: { crew: now, members: [] } }),
    [INVITE]: () => {
      now = has(crews[0]!);
      return { json: { crew: crews[0], puzzleIn: now } };
    },
    "DELETE /crews/c1/games/g0": () => {
      now = null;
      return { status: 204 };
    },
    ...more,
  });
  page = await show(
    <CrewsDeskProvider
      identity={maya()}
      apiBase="https://api.test"
      bearer={bearer}
      epoch=""
    >
      <Room first={first} people={people} />
      <Toaster />
    </CrewsDeskProvider>,
  );
  await page.settle();
  return {
    page,
    asked: () => calls.filter((call) => !call.startsWith("GET")),
  };
}
const panel = () => page!.host.querySelector("[data-panel]")!;
const rows = () => {
  const section = panel().querySelector("section");
  return (
    section && {
      says: [
        ...section.querySelectorAll("p:not([role]), span.font-medium"),
      ].map((line) => line.textContent),
      buttons: [...section.querySelectorAll("button")].map(
        (b) => `${b.textContent}${b.disabled ? " (off)" : ""}`,
      ),
      why: section.querySelector("[role=alert]")?.textContent ?? null,
    }
  );
};
const spoken = () => panel().querySelector("[role=status]")!.textContent;
/** The page goes, which sends at once what was held. */
const pageGoes = async () => {
  await act(async () => {
    window.dispatchEvent(new Event("pagehide"));
  });
  await page!.settle();
};

describe("a crew in Share this room", () => {
  it("says who can come and until when, over the link", async () => {
    const { asked } = await open([sunday()]);
    expect(rows()).toEqual({
      says: ["Sunday crew", BODY],
      buttons: ["Invite Sunday crew"],
      why: null,
    });
    const said = panel().textContent!;
    expect(said.indexOf("Share this room")).toBeLessThan(
      said.indexOf("Sunday crew"),
    );
    expect(said.indexOf("Sunday crew")).toBeLessThan(
      said.indexOf("Anyone with the link"),
    );
    expect(asked()).toEqual([]);
  });

  it("holds the press with Undo, and nobody has heard", async () => {
    const { page, asked } = await open([sunday()]);
    await page.press("Invite Sunday crew");
    expect(rows()).toEqual({
      says: ["Inviting Sunday crew", BODY],
      buttons: ["Undo"],
      why: null,
    });
    expect(spoken()).toBe("Inviting Sunday crew");
    expect(document.activeElement?.textContent).toBe("Undo");
    await page.press("Undo");
    expect(rows()?.buttons).toEqual(["Invite Sunday crew"]);
    expect(document.activeElement?.textContent).toBe("Invite Sunday crew");
    await pageGoes();
    expect(asked()).toEqual([]);
  });

  it("the second of two quick clicks is not Undo", async () => {
    const { page } = await open([sunday()]);
    await page.press("Invite Sunday crew");
    await act(async () => {
      page
        .find("Undo")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    });
    expect(rows()?.buttons).toEqual(["Undo"]);
  });

  it("once the server has heard, says that the crew is invited, and the host can take the puzzle out", async () => {
    const { page, asked } = await open([sunday()]);
    await page.press("Invite Sunday crew");
    await pageGoes();
    expect(rows()).toEqual({
      says: ["Sunday crew is invited.", BODY],
      buttons: ["Remove puzzle from crew…"],
      why: null,
    });
    expect(spoken()).toBe("Sunday crew is invited.");
    await page.press("Remove puzzle from crew…");
    expect(page.text()).toContain("Remove Tuesday Mini from Sunday crew?");
    expect(page.text()).toContain(
      "Everyone in the room can keep solving. Unanswered invitations disappear. Nobody is notified.",
    );
    await page.press("Remove puzzle");
    expect(asked()).toEqual([INVITE, "DELETE /crews/c1/games/g0"]);
    expect(page.text()).toContain("Tuesday Mini was removed from the crew.");
    expect(rows()?.buttons).toEqual(["Invite Sunday crew"]);
  });

  it("with several crews, a button for each, and the others rest while one is held", async () => {
    const film = crew({
      crewId: "c3",
      name: null,
      people: [person("maya"), person("theo"), person("lou")],
    });
    const { page } = await open([sunday(), office, film]);
    expect(rows()).toEqual({
      says: [BODY],
      buttons: [
        "Invite Sunday crew",
        "Invite Office crew",
        "Invite crew with Theo and Lou",
      ],
      why: null,
    });
    await page.press("Invite Office crew");
    expect(rows()).toEqual({
      says: [BODY, "Inviting Office crew"],
      buttons: [
        "Invite Sunday crew (off)",
        "Undo",
        "Invite crew with Theo and Lou (off)",
      ],
      why: null,
    });
  });

  it("has no row with no crew, with a crew the host is not in, and once a crew has the puzzle", async () => {
    await open([]);
    expect(rows()).toBeNull();
    expect(panel().textContent).toMatch(
      /^Share this roomAnyone with the link can join or invite others\./,
    );
    await page!.close();
    await open(
      [sunday()],
      {},
      {
        people: [
          { userId: "oskar", role: "host" },
          { userId: "maya", role: "solver" },
          { userId: "theo", role: "solver" },
        ],
      },
    );
    expect(rows()).toBeNull();
    await page!.close();
    await open([office, sunday()], {}, { crew: has(sunday(), false) });
    expect(rows()).toBeNull();
    await page!.close();
    // Whoever started it with the wrong crew can take it out here, and then invite the right one.
    await open([office, sunday()], {}, { crew: has(sunday()) });
    expect(rows()).toEqual({
      says: ["Tuesday Mini is in Sunday crew.", BODY],
      buttons: ["Remove puzzle from crew…"],
      why: null,
    });
  });

  it("reads the room again when it is opened, since somebody else may have invited a crew", async () => {
    await open([sunday()], {
      "GET /games/g0": { json: { crew: has(sunday(), false), members: [] } },
    });
    expect(rows()).toBeNull();
  });
});

describe("when the crew was not invited", () => {
  const cases: [string, Answers[string], string][] = [
    [
      "another crew has the puzzle, and the reader is not in that one",
      { json: { crew: sunday(), puzzleIn: null } },
      "Couldn’t invite Sunday crew.",
    ],
    [
      "too many today",
      { status: 429, json: { error: "RATE_LIMITED", message: "" } },
      "The crew has started a lot of puzzles today. Try again later.",
    ],
    [
      "solved a moment before",
      {
        status: 409,
        json: { error: "GAME_ENDED", message: "", how: "solved" },
      },
      "The puzzle is already solved.",
    ],
    [
      "the reader has been removed from the crew",
      { status: 404, json: { error: "CREW_NOT_FOUND", message: "" } },
      "Crew not found.",
    ],
    [
      "a server from before the route",
      { status: 404, json: { error: "NOT_FOUND" } },
      "Couldn’t invite Sunday crew.",
    ],
  ];
  it.each(cases)(
    "%s: says so, with the button back",
    async (_, answer, why) => {
      await open([sunday()], { [INVITE]: answer });
      await page!.press("Invite Sunday crew");
      await pageGoes();
      expect(rows()).toEqual({
        says: ["Sunday crew", BODY],
        buttons: ["Invite Sunday crew"],
        why,
      });
    },
  );

  it("another of the reader's crews was first: says which has the puzzle", async () => {
    await open([sunday(), office], {
      [INVITE]: { json: { crew: sunday(), puzzleIn: has(office, false) } },
      "GET /games/g0": { json: { crew: null, members: [] } },
    });
    await page!.press("Invite Sunday crew");
    await pageGoes();
    expect(rows()).toEqual({
      says: [
        "Tuesday Mini is in Office crew.",
        "Someone else invited a crew first.",
      ],
      buttons: [],
      why: null,
    });
  });
});

describe("with the panel put away", () => {
  it("goes on, and a toast says that the crew is invited", async () => {
    const { page, asked } = await open([sunday()]);
    await page.press("Invite Sunday crew");
    await act(async () => setPanel(false));
    expect(asked()).toEqual([]);
    await pageGoes();
    expect(asked()).toEqual([INVITE]);
    expect(page.text()).toContain("Sunday crew is invited.");
  });

  it("is sent at once when the reader goes out of the room", async () => {
    const { page: here, asked } = await open([sunday()]);
    await here.press("Invite Sunday crew");
    await here.close();
    page = null;
    await waitFor(() => expect(asked()).toEqual([INVITE]));
  });

  it("is never sent once the puzzle is solved, which has its own way to add a crew", async () => {
    const { page, asked } = await open([sunday()]);
    await page.press("Invite Sunday crew");
    await act(async () => setOver(true));
    expect(rows()).toBeNull();
    await pageGoes();
    expect(asked()).toEqual([]);
  });
});
