// @vitest-environment happy-dom
// Which crew a finished room is of, while people look at its finish.
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { withLate } from "./FinishOffer";
import { crew, show, stubApi } from "./crews.test-util";
import type { Screen } from "./crews.test-util";
import { useRoomCrew } from "./useRoomCrew";

const bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const sunday = { ...crew(), canRemovePuzzle: true };
const office = {
  ...crew({ crewId: "c2", name: "Office crew" }),
  canRemovePuzzle: true,
};
const first = {
  crew: null,
  members: [{ userId: "maya", joinedAt: "2026-12-22T18:00:00.000Z" }],
};

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
});
function Room(how: { over: boolean; firstIsOver: boolean }) {
  const said = useRoomCrew({
    apiBase: "https://api.test",
    bearer,
    gameId: "g0",
    first,
    ...how,
  });
  return (
    <>
      <p>{`${said.crew?.name ?? "none"}, ${said.members.length}`}</p>
      <button onClick={() => said.crewIs(office)}>Office</button>
    </>
  );
}
const says = () => screen!.host.querySelector("p")!.textContent;
const back = () =>
  act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
const view = (crew: unknown) => ({
  json: {
    crew,
    members: [
      ...first.members,
      { userId: "theo", joinedAt: "2026-12-22T18:01:00.000Z" },
    ],
  },
});

it("asks nothing before the finish, and reads the room as it is at one seen live", async () => {
  const { calls } = stubApi({ "GET /games/g0": view(sunday) });
  screen = await show(<Room over={false} firstIsOver={false} />);
  await back();
  expect(calls).toEqual([]);
  await screen.close();
  screen = await show(<Room over firstIsOver={false} />);
  expect(says()).toBe("Sunday crew, 2");
});

it("takes a room opened finished at its word, and reads it again when somebody comes back to it", async () => {
  const { calls } = stubApi({ "GET /games/g0": view(sunday) });
  screen = await show(<Room over firstIsOver />);
  expect([calls.length, says()]).toEqual([0, "none, 1"]);
  await back();
  await screen.settle();
  expect(says()).toBe("Sunday crew, 2");
});

it("an answer from before a press does not undo the press", async () => {
  const answers: (() => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((done) =>
          answers.push(() =>
            done(new Response(JSON.stringify(view(null).json))),
          ),
        ),
    ),
  );
  screen = await show(<Room over firstIsOver={false} />);
  await screen.press("Office");
  answers.forEach((answer) => answer());
  await screen.settle();
  expect(says()).toBe("Office crew, 1");
});

it("somebody whose seat came after the solve is late, and one the room does not name is not", () => {
  const people = ["maya", "theo", "ines"].map((userId) => ({ userId }));
  const joined = [
    { userId: "maya", joinedAt: "2026-12-22T18:00:00.000Z" },
    { userId: "theo", joinedAt: "2026-12-22T19:00:00.001Z" },
  ];
  expect(
    withLate(people, joined, "2026-12-22T19:00:00.000Z").map((one) => one.late),
  ).toEqual([false, true, false]);
});
