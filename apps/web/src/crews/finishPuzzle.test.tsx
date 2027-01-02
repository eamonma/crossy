// @vitest-environment happy-dom
// The puzzle that was just solved, at its finish: which crew it can be added to, what is said once it is in
// one, and the way out (PROTOCOL.md section 12d, "At a finish"). Which crews are offered is
// vectors/crews/offered.json; this holds what a person reads and what the server is asked.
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
import { CrewsDeskProvider } from "./desk";
import { FinishOffer } from "./FinishOffer";
import type { FinishedRoom } from "./FinishOffer";
import { InvitationsProvider } from "./InvitationsProvider";
import { crew, maya, person, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";

const next = vi.fn();
const toCrew = vi.fn();
let page: Screen | null = null;
beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await act(async () => dismissToasts());
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});
afterAll(() => new Promise<void>((done) => setTimeout(done, 250)));

const seat = (
  userId: string,
  more: Partial<FinishedRoom["people"][number]> = {},
): FinishedRoom["people"][number] => ({
  userId,
  name: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  color: "#000001",
  role: "solver",
  ...more,
});
const room = (some: Partial<FinishedRoom> = {}): FinishedRoom => ({
  gameId: "g0",
  title: "Tuesday Mini",
  completedAt: "2026-12-22T19:00:00.000Z",
  mask: ["..#"],
  people: [seat("maya"), seat("theo")],
  crew: null,
  ...some,
});
const five = (more: Partial<Crew> = {}): Crew =>
  crew({
    people: ["maya", "theo", "priya", "sam", "lena"].map((id) => person(id)),
    ...more,
  });
const office = crew({
  crewId: "c2",
  name: "Office crew",
  people: [person("maya"), person("theo"), person("ines")],
});
const inRoom = (one: Crew, canRemovePuzzle = true): RoomCrew => ({
  crewId: one.crewId,
  name: one.name,
  people: one.people,
  canRemovePuzzle,
});

function Room({ it }: { it: FinishedRoom }) {
  const [has, setHas] = useState(it.crew);
  return (
    <FinishOffer
      room={{ ...it, crew: has }}
      you="maya"
      onCrewIs={setHas}
      onNext={next}
      onCrew={toCrew}
    />
  );
}
async function open(it: FinishedRoom, crews: Crew[], more: Answers = {}) {
  const sent: string[] = [];
  const noted: Answers = {};
  for (const [key, answer] of Object.entries(more))
    noted[key] = (body, asked) => {
      sent.push(`${key} ${JSON.stringify(body)}`);
      return typeof answer === "function" ? answer(body, asked) : answer;
    };
  stubApi({
    "GET /crews": { json: { crews } },
    "GET /invitations": {
      json: { waiting: [], passed: [], ended: [], notices: [] },
    },
    ...noted,
  });
  const identity = maya();
  const bearer = {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  };
  page = await show(
    <CrewsDeskProvider
      identity={identity}
      apiBase="https://api.test"
      bearer={bearer}
      epoch=""
    >
      <InvitationsProvider
        you="maya"
        guest={false}
        apiBase="https://api.test"
        bearer={bearer}
        open={null}
        rooms={null}
        onAsked={vi.fn()}
        epoch="1"
        board
        onRoom={vi.fn()}
        onCrew={vi.fn()}
        onWait={() => Promise.resolve(null)}
      >
        <Room it={it} />
      </InvitationsProvider>
      <Toaster />
    </CrewsDeskProvider>,
  );
  await page.settle();
  return { page, sent };
}
const rows = () =>
  [...page!.host.querySelectorAll(".crew-finish")].map((row) => ({
    says: row.querySelector("h2")!.textContent,
    line: row.querySelector("[role=status]")!.textContent,
    why: row.querySelector("[role=alert]")?.textContent ?? null,
    buttons: [...row.querySelectorAll("button")].map((b) => b.textContent),
  }));
const ADD = "POST /crews/c1/people";
const OUT = "DELETE /crews/c1/games/g0";

describe("a finish offers the puzzle to a crew before anything else", () => {
  it("two of a crew of five: names the crew and who will see, and offers that crew before a new one", async () => {
    await open(room(), [five()]);
    expect(rows()).toEqual([
      {
        says: "Add Tuesday Mini to Sunday crew?",
        line: "Priya, Sam, and Lena will see who solved which squares. No letters.",
        why: null,
        buttons: ["Add puzzle to Sunday crew"],
      },
      {
        says: "Solve another puzzle with Sunday crew?",
        line: "",
        why: null,
        buttons: ["Choose next puzzle", "Make a new crew"],
      },
    ]);
    await page!.press("Choose next puzzle");
    // New game opens with the crew they share, and these people beside it.
    expect(next).toHaveBeenCalledWith({ crewId: "c1", afterGameId: "g0" });
  });

  it("two of a crew of five can make a crew of their own, and are told which one they are in", async () => {
    await open(room(), [five()]);
    await page!.press("Make a new crew");
    expect(page!.text()).toContain(
      "You already have a crew with these people: Sunday crew.",
    );
    expect(page!.find("Make a crew")).toHaveProperty("disabled", false);
  });

  it("three of a crew of five and somebody new: the next puzzle, then a crew of their own", async () => {
    const people = ["maya", "theo", "priya", "ivo"].map((id) => seat(id));
    await open(room({ people }), [five()]);
    expect(rows()[1]).toMatchObject({
      says: "Solve another puzzle?",
      buttons: ["Choose next puzzle", "Make a new crew"],
    });
  });

  it("in the crew's own room, those who were there are not offered a new crew", async () => {
    await open(room({ crew: inRoom(five()) }), [five()]);
    expect(rows()[1]).toMatchObject({
      says: "Solve another puzzle with Sunday crew?",
      buttons: ["Choose next puzzle"],
    });
  });

  it("everyone in the crew: says nothing of anybody missing", async () => {
    await open(room(), [crew({ people: [person("maya"), person("theo")] })]);
    expect(rows()[0]).toMatchObject({
      says: "Add Tuesday Mini to Sunday crew?",
      line: "",
    });
    expect(rows()[1]!.says).toBe("Solve another puzzle with Sunday crew?");
  });

  it("two crews: a button for each, the nearest first", async () => {
    await open(room(), [five(), office]);
    expect(rows()[0]).toEqual({
      says: "Add Tuesday Mini to a crew?",
      line: "People in the crew will see who solved which squares. No letters.",
      why: null,
      buttons: ["Add puzzle to Office crew", "Add puzzle to Sunday crew"],
    });
  });

  it("a crew nobody named is called by its people", async () => {
    await open(room(), [
      crew({
        name: null,
        people: [person("maya"), person("theo"), person("priya")],
      }),
    ]);
    expect(rows()[0]).toMatchObject({
      says: "Add Tuesday Mini to your crew with Theo and Priya?",
      buttons: ["Add puzzle to crew with Theo and Priya"],
    });
  });

  it("a large crew nobody named has a button that says a few of its people and counts the rest", async () => {
    const ids = ["maya", "theo", "priya", "sam", "lena", "ivo"];
    await open(room(), [
      crew({ name: null, people: ids.map((id) => person(id)) }),
    ]);
    expect(rows()[0]!.buttons).toEqual([
      "Add puzzle to crew with Theo, Priya, and 3 more",
    ]);
  });

  it("is not for somebody who came after the solve, who is not asked to make a second crew first either", async () => {
    await open(
      room({
        people: [seat("maya", { late: true }), seat("theo"), seat("ivo")],
      }),
      [five()],
    );
    expect(rows().map((row) => row.says)).toEqual(["Solve another puzzle?"]);
  });

  it("people who share no crew are still offered one of their own", async () => {
    await open(room(), []);
    expect(rows().map((row) => row.says)).toEqual(["Make a crew with Theo?"]);
  });
});

describe("adding", () => {
  it("sends the press at once, says where the puzzle is, and Undo is the way out", async () => {
    const { page, sent } = await open(room(), [five()], {
      [ADD]: { json: { crew: five(), puzzleIn: inRoom(five()) } },
      [OUT]: { status: 204 },
    });
    await page.press("Add puzzle to Sunday crew");
    expect(sent).toEqual([`${ADD} {"fromGameId":"g0","people":[]}`]);
    expect(rows()[0]).toMatchObject({
      says: "Tuesday Mini is in Sunday crew.",
      buttons: ["Undo"],
    });
    // The keyboard goes on from what took the button's place.
    expect(document.activeElement?.textContent).toBe("Undo");
    expect(rows()[1]!.says).toBe("Solve another puzzle with Sunday crew?");
    await page.press("Undo");
    expect(sent.at(-1)).toBe(`${OUT} null`);
    expect(rows()[0]!.says).toBe("Add Tuesday Mini to Sunday crew?");
    expect(document.activeElement?.textContent).toBe(
      "Add puzzle to Sunday crew",
    );
  });

  it("a press that lost to another of the reader's crews says which has the puzzle", async () => {
    await open(room(), [five(), office], {
      [ADD]: { json: { crew: five(), puzzleIn: inRoom(office) } },
    });
    await page!.press("Add puzzle to Sunday crew");
    expect(rows()[0]).toMatchObject({
      says: "Tuesday Mini is in Office crew.",
      line: "Someone else added Tuesday Mini first.",
      buttons: ["Remove puzzle from crew…"],
    });
  });

  it("a press that lost to a crew the reader is not in says only that nothing was added", async () => {
    await open(room(), [five()], {
      [ADD]: { json: { crew: five(), puzzleIn: null } },
    });
    await page!.press("Add puzzle to Sunday crew");
    expect(rows()[0]).toMatchObject({
      says: "Add Tuesday Mini to Sunday crew?",
      why: "Couldn’t add Tuesday Mini to Sunday crew.",
      buttons: ["Add puzzle to Sunday crew"],
    });
  });

  it("a failure is said, and the offer stands", async () => {
    await open(room(), [five()], { [ADD]: { status: 422, json: {} } });
    await page!.press("Add puzzle to Sunday crew");
    expect(rows()[0]).toMatchObject({
      why: "Couldn’t add Tuesday Mini to Sunday crew.",
      buttons: ["Add puzzle to Sunday crew"],
    });
    await page!.close();
    // Where the reader can do something about it, that is what is said.
    await open(room(), [five()], { [ADD]: { status: 500, json: {} } });
    await page!.press("Add puzzle to Sunday crew");
    expect(rows()[0]!.why).toBe(
      "Couldn’t reach Crossy. Check your connection and try again.",
    );
  });

  it("Undo that fails says so, and the puzzle is still said to be there", async () => {
    await open(room(), [five()], {
      [ADD]: { json: { crew: five(), puzzleIn: inRoom(five()) } },
      [OUT]: { status: 403, json: { error: "FORBIDDEN", message: "" } },
    });
    await page!.press("Add puzzle to Sunday crew");
    await page!.press("Undo");
    expect(rows()[0]).toMatchObject({
      says: "Tuesday Mini is in Sunday crew.",
      why: "Couldn’t remove Tuesday Mini from the crew.",
      buttons: ["Undo"],
    });
  });

  it("adding a person says that the puzzle joined with them", async () => {
    const duo = crew({ people: [person("maya"), person("theo")] });
    const three = {
      ...duo,
      people: [...duo.people, person("oskar", { asked: true, joinedAt: null })],
    };
    await open(
      room({ people: [seat("maya"), seat("theo"), seat("oskar")] }),
      [duo],
      { [ADD]: { json: { crew: three, puzzleIn: inRoom(three) } } },
    );
    expect(rows().map((row) => row.says)).toEqual([
      "Add Tuesday Mini to Sunday crew?",
      "Add Oskar to Sunday crew?",
    ]);
    await page!.press("Add Oskar");
    expect(rows()[0]).toMatchObject({
      says: "Tuesday Mini is in Sunday crew.",
      buttons: ["Undo"],
    });
    expect(rows()[1]!.line).toBe("Invitation sent to Oskar.");
  });
});

describe("Choose next puzzle, when exactly the crew solved", () => {
  const duo = crew({ people: [person("maya"), person("theo")] });

  it("adds the puzzle as it did, and says so with Undo", async () => {
    const { sent } = await open(room(), [duo], {
      [ADD]: { json: { crew: duo, puzzleIn: inRoom(duo) } },
      [OUT]: { status: 204 },
    });
    await page!.press("Choose next puzzle");
    expect(next).toHaveBeenCalledWith({ crewId: "c1" });
    expect(sent).toEqual([`${ADD} {"fromGameId":"g0","people":[]}`]);
    const toast = () => document.querySelector(".toast-card")?.textContent;
    expect(toast()).toContain("Tuesday Mini is in Sunday crew.");
    const [undo] = [...document.querySelectorAll<HTMLElement>(".toast-action")];
    await page!.press(undo!);
    expect(sent.at(-1)).toBe(`${OUT} null`);
    await waitFor(() =>
      expect(page!.text()).toContain("Tuesday Mini was removed from the crew."),
    );
  });

  it("says when the puzzle was not added, whatever the reason", async () => {
    for (const answer of [
      { json: { crew: duo, puzzleIn: null } },
      { status: 500, json: {} },
    ]) {
      await open(room(), [duo], { [ADD]: answer });
      await page!.press("Choose next puzzle");
      expect(document.querySelector(".toast-card")?.textContent).toContain(
        "Couldn’t add Tuesday Mini to Sunday crew.",
      );
      await act(async () => dismissToasts());
      await page!.close();
    }
  });

  it("does not add a puzzle again that the reader has just taken out", async () => {
    const { sent } = await open(room(), [duo], {
      [ADD]: { json: { crew: duo, puzzleIn: inRoom(duo) } },
      [OUT]: { status: 204 },
    });
    await page!.press("Add puzzle to Sunday crew");
    await page!.press("Undo");
    await page!.press("Choose next puzzle");
    expect(sent.filter((one) => one.startsWith("POST"))).toHaveLength(1);
  });
});

describe("the way out of a crew that has the puzzle", () => {
  it("is there for somebody who may, asks first, and then the puzzle can be added again", async () => {
    const { sent } = await open(room({ crew: inRoom(five()) }), [five()], {
      [OUT]: { status: 204 },
    });
    expect(rows()[0]).toMatchObject({
      says: "Tuesday Mini is in Sunday crew.",
      buttons: ["Remove puzzle from crew…"],
    });
    await page!.press("Remove puzzle from crew…");
    expect(page!.text()).toContain("Remove Tuesday Mini from Sunday crew?");
    expect(page!.text()).toContain(
      "Everyone who solved the puzzle keeps the room. Nobody is notified.",
    );
    expect(sent).toEqual([]);
    await page!.press("Remove puzzle");
    expect(sent).toEqual([`${OUT} null`]);
    expect(rows()[0]!.says).toBe("Add Tuesday Mini to Sunday crew?");
  });

  it("is not there for anybody else, and neither is its row", async () => {
    await open(room({ crew: inRoom(five(), false) }), [five()]);
    expect(rows().map((row) => row.says)).toEqual([
      "Solve another puzzle with Sunday crew?",
    ]);
  });
});
