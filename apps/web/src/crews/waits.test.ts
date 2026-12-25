// A puzzle being made has no card here yet, so its invitation is left out rather than drawn as a question
// (PROTOCOL.md section 12d, "A puzzle being made").
import { afterEach, expect, it, vi } from "vitest";
import { crewsApi } from "./api";
import { stubApi } from "./crews.test-util";

afterEach(() => vi.unstubAllGlobals());

const crew = { crewId: "sun", name: "Sunday crew", people: [] };
const base = {
  askedAt: "2026-12-24T20:00:00.000Z",
  askedBy: { userId: "theo", name: "Theo", inCrew: true },
  crew,
  fromGameId: null,
};
const wait = (invitationId: string) => ({
  ...base,
  invitationId,
  kind: "wait",
  game: null,
  wait: {
    waitingRoomId: "room",
    size: 9,
    level: "easy",
    words: null,
    here: [],
  },
});
const question = (invitationId: string) => ({
  ...base,
  invitationId,
  kind: "crew",
  game: null,
  wait: null,
});

it("leaves out a puzzle being made, and nothing beside it", async () => {
  stubApi({
    "GET /invitations": {
      json: {
        waiting: [
          { ...wait("w1"), toast: true },
          { ...question("q1"), toast: true },
        ],
        passed: [
          { ...wait("w2"), keptUntil: null },
          { ...question("q2"), keptUntil: "2027-01-20T20:00:00.000Z" },
        ],
        ended: [],
        notices: [],
      },
    },
  });
  const token = () => Promise.resolve("token");
  const api = crewsApi("https://api.test", { getToken: token, refresh: token });
  const answer = await api.invitations(null);
  const list = answer.ok ? answer.value?.list : null;
  expect(list?.waiting.map((row) => row.invitationId)).toEqual(["q1"]);
  expect(list?.passed.map((row) => row.invitationId)).toEqual(["q2"]);
});
