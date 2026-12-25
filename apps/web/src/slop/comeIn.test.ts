// @vitest-environment happy-dom
// Into a waiting room by its id, which is all that a crew's invitation and page have of one. Its address
// is its link's, so the link is read first, and a puzzle that has landed since is a game.
import { afterEach, expect, it, vi } from "vitest";
import { stubApi } from "../crews/crews.test-util";
import type { Answers } from "../crews/crews.test-util";
import { slopApi } from "./api";
import { comeIn } from "./comeIn";
import { latelyIn } from "./lately";
import { ROOM, TOKEN, waiting } from "./slop.test-util";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});
const token = () => Promise.resolve("token");
const READ = `GET /slop/rooms/${ROOM}`;
const enter = (answers: Answers) => {
  stubApi(answers);
  return comeIn(
    slopApi("https://api.test", { getToken: token, refresh: token }),
    "ivo",
    ROOM,
  );
};

it("answers with its address, and this browser knows it is in", async () => {
  expect(await enter({ [READ]: { json: waiting() } })).toEqual({
    token: TOKEN,
  });
  expect(latelyIn("ivo")).toEqual([
    { roomId: ROOM, token: TOKEN, mine: false },
  ]);
});

it("answers with the game once there is one, and keeps nothing of the wait", async () => {
  expect(
    await enter({ [READ]: { json: waiting({}, { gameId: "g1" }) } }),
  ).toEqual({ gameId: "g1" });
  expect(latelyIn("ivo")).toEqual([]);
});

it("says why not", async () => {
  expect(await enter({ [READ]: { status: 503 } })).toEqual({
    refused: "Couldn’t reach Crossy. Check your connection and try again.",
  });
  // A link this build cannot read has no address to go to.
  expect(
    await enter({ [READ]: { json: { ...waiting(), link: "https://x/y" } } }),
  ).toEqual({ refused: "Something went wrong. Try again." });
});
