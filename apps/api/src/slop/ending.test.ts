// What a puzzle of Slop's ends with (PROTOCOL.md section 12, "A show", and 12e): who gets one, and that nobody is
// told of it before their game is completed, whoever they are and however they ask (INV-6).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SlopWait } from "@crossy/protocol";
import { BOOT_TIMEOUT_MS, errorOf, startHarness } from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
let mara: Person;
let ivo: Person;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  await h.maker.beat();
  mara = await h.person("Mara");
  ivo = await h.person("Ivo", []);
  h.flags.setStagesEndings(mara.id, true);
});

const SHOW = {
  props: [],
  events: [{ at: 1, for: 0.5, who: ["letters of QUOKKA"], turn: 10 }],
  home: 5,
  still: 4,
};
const MADE_UP = /"show"|QUOKKA|stages|ending/i;

async function game(): Promise<{ wait: SlopWait; gameId: string }> {
  const wait = await h.ask(mara);
  h.wait(1_000);
  expect((await h.join(ivo, wait)).status).toBe(200);
  await h.maker.finish(wait.ask.askId);
  const { gameId } = await h.look(mara, wait.waitingRoomId);
  return { wait, gameId: gameId! };
}
const ending = (who: Person, gameId: string) =>
  h.call(who, "GET", `/games/${gameId}/ending`);
const NONE = { status: 404, error: "ENDING_NOT_FOUND" };

describe("who gets an ending", () => {
  const stages = async (): Promise<unknown> =>
    (
      await h.rows(
        "select stages_ending from slop_asks order by asked_at desc limit 1",
      )
    )[0];

  it("whoever has the flag when they ask, and it is written with the ask", async () => {
    const wait = await h.ask(mara);
    expect(await stages()).toEqual({ stages_ending: true });
    // Switched off later, this puzzle keeps what it was asked with.
    h.flags.setStagesEndings(mara.id, false);
    await h.maker.fail(wait.ask.askId, "unfinished");
    expect(await stages()).toEqual({ stages_ending: true });
    h.wait(1_000);
    await h.ok(mara, "POST", `/slop/rooms/${wait.waitingRoomId}/asks`, {
      words: "another",
      size: 9,
      level: "easy",
    });
    expect(await stages()).toEqual({ stages_ending: false });
  });

  it("nobody else", async () => {
    const zoe = await h.person("Zoe");
    await h.ask(zoe);
    expect(await stages()).toEqual({ stages_ending: false });
  });

  it("INV-6: no answer before the game says that there will be one, to whoever asked neither", async () => {
    const said = async (on: boolean): Promise<string> => {
      await h.admin.query("delete from slop_rooms");
      h.flags.setStagesEndings(mara.id, on);
      const answers: unknown[] = [];
      answers.push(await h.ok(mara, "GET", "/me"));
      const wait = await h.ask(mara);
      answers.push(wait, await h.look(mara, wait.waitingRoomId));
      answers.push(await h.ok(mara, "GET", "/slop/asking"));
      await h.maker.finish(wait.ask.askId);
      const { gameId } = await h.look(mara, wait.waitingRoomId);
      answers.push(await h.ok(mara, "GET", `/games/${gameId}`));
      answers.push(await errorOf(await ending(mara, gameId!)));
      const text = JSON.stringify(answers);
      expect(text).not.toMatch(/stages|stage-slop/i);
      // Ids, links and times are new each time.
      return text
        .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id")
        .replace(
          /slop\/[\w-]{22}|"inviteCode":"\w+"|\d{4}-\d\d-\d\dT[\d:.]+Z/g,
          "",
        );
    };
    expect(await said(true)).toBe(await said(false));
  });
});

describe("GET /games/{id}/ending", () => {
  it("INV-6: until the game is completed the answer is the one for a puzzle with none", async () => {
    const { wait, gameId } = await game();
    const none = await ending(mara, gameId);
    const headers = [...none.headers].filter(([name]) => name !== "date");
    expect(await errorOf(none)).toEqual(NONE);
    await h.maker.stage(wait.ask.askId, null);
    await h.maker.stage(wait.ask.askId, SHOW);
    for (const who of [mara, ivo]) {
      const res = await ending(who, gameId);
      expect([...res.headers].filter(([name]) => name !== "date")).toEqual(
        headers,
      );
      expect(await errorOf(res)).toEqual(NONE);
    }
    // Nor does any other answer about the game or the wait.
    for (const path of [
      `/games/${gameId}`,
      "/games",
      "/puzzles",
      "/me/usage",
      `/slop/rooms/${wait.waitingRoomId}`,
      `/slop/link/${wait.link.slice(wait.link.lastIndexOf("/") + 1)}`,
    ])
      expect(JSON.stringify(await h.ok(mara, "GET", path)), path).not.toMatch(
        MADE_UP,
      );
  });

  it("gives everybody in the room the show once it is solved, with no layers beside it", async () => {
    const { wait, gameId } = await game();
    await h.maker.stage(wait.ask.askId, SHOW);
    await h.solve(gameId);
    for (const who of [mara, ivo]) {
      const res = await ending(who, gameId);
      expect(res.headers.get("cache-control")).toBe("private, no-cache");
      expect(await res.json()).toEqual({ art: [], show: SHOW });
    }
    const stranger = await h.person("Stranger", []);
    expect(await errorOf(await ending(stranger, gameId))).toMatchObject({
      error: "NOT_PARTICIPANT",
    });
  });

  it("one that is ready after the last letter is there for whoever asks later", async () => {
    const { wait, gameId } = await game();
    await h.solve(gameId);
    expect(await errorOf(await ending(mara, gameId))).toEqual(NONE);
    await h.maker.stage(wait.ask.askId, null);
    expect(await errorOf(await ending(mara, gameId))).toEqual(NONE);
    await h.maker.stage(wait.ask.askId, SHOW);
    expect(await (await ending(mara, gameId)).json()).toMatchObject({
      show: SHOW,
    });
  });

  it("INV-6: a game that was given up is never told", async () => {
    const { wait, gameId } = await game();
    await h.maker.stage(wait.ask.askId, SHOW);
    await h.close(gameId);
    expect(await errorOf(await ending(mara, gameId))).toEqual(NONE);
  });

  it("INV-6: another room of the same puzzle is told when it is solved, and not before", async () => {
    const { wait, gameId } = await game();
    await h.maker.stage(wait.ask.askId, SHOW);
    await h.solve(gameId);
    const [puzzle] = await h.rows<{ puzzle_id: string }>(
      "select puzzle_id from games where game_id = $1",
      [gameId],
    );
    const again = await h.ok<{ gameId: string }>(mara, "POST", "/games", {
      puzzleId: puzzle!.puzzle_id,
    });
    expect(await errorOf(await ending(mara, again.gameId))).toEqual(NONE);
    await h.solve(again.gameId);
    expect((await ending(mara, again.gameId)).status).toBe(200);
  });

  it("a puzzle with its maker's own ending keeps that one", async () => {
    const { wait, gameId } = await game();
    await h.maker.stage(wait.ask.askId, SHOW);
    const layer = {
      picture: "a".repeat(64),
      alt: null,
      frame: { x: 0, y: 0, w: 9, h: 9 },
    };
    const has = (ending: object) =>
      h.admin.query(
        `update games set puzzle_snapshot = jsonb_set(puzzle_snapshot, '{ending}', $2) where game_id = $1`,
        [gameId, JSON.stringify(ending)],
      );
    const told = async () => (await ending(mara, gameId)).json();
    await has({ art: [layer] });
    await h.solve(gameId);
    expect(await told()).toEqual({ art: [layer] });
    const strip = { things: [], boards: [{}, { ms: 100 }] };
    await has({ art: [], strip });
    expect(await told()).toEqual({ art: [], strip });
    await has({ art: [] });
    expect(await told()).toEqual({ art: [], show: SHOW });
  });
});
