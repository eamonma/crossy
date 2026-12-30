// An ask, told in the room or sent to a phone (PROTOCOL.md section 12h; DESIGN.md D45). What Apple and Google
// are sent is vectors/asks/notification.json's; here is who hears, and when their phones do too. A real
// actor with recording connections, and fake senders, so nothing leaves the process.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  askNotification,
  askNotificationForAndroid,
  askNotificationForWeb,
} from "@crossy/protocol";
import type { ServerMessage, WebDevice } from "@crossy/protocol";
import { GameActor } from "../actor";
import type { Connection, SeatConnection } from "../actor";
import { hydrateGame } from "../hydrate";
import type { GamePersistence } from "../writer";
import type { AlertRequest, AlertResult } from "./apns";
import { readAskToTell, tellAsk } from "./ask";
import type { AskToTell } from "./ask";
import type { DataMessage } from "./fcm";
import type { WebRequest } from "./webpush";

const GAME = "b1000000-0000-4000-8000-000000000001";
const GREG = "a1000000-0000-4000-8000-000000000001";
const LEON = "a1000000-0000-4000-8000-000000000002";
const MAYA = "a1000000-0000-4000-8000-000000000003";
const NOW = Date.parse("2026-12-27T21:00:00.000Z");
const iphone = { token: "ab".repeat(32), environment: "production" as const };
const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" as const };
const browser: WebDevice = {
  platform: "web",
  token: "https://web.push.apple.com/SECRETADDRESS",
  keys: {
    p256dh:
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  },
};
const ASK: AskToTell = {
  userId: LEON,
  by: GREG,
  ask: {
    gameId: GAME,
    clue: { number: 36, direction: "down" },
    askedAt: "2026-12-27T20:00:00.000Z",
    title: "SECRET asked you about 36 Down",
    body: "SECRET turn",
    sounds: true,
  },
  wasFilled: false,
  again: false,
  devices: [iphone, droid],
};
const NOTICE = {
  type: "asked",
  by: GREG,
  clue: { number: 36, direction: "down" },
  askedAt: "2026-12-27T20:00:00.000Z",
  wasFilled: false,
};
const NOBODY = { told: false, sent: 0, failed: 0, dead: [] };

const persistence: GamePersistence = {
  flush: () => Promise.resolve(),
  flushTerminal: (_id, _events, _checks, _votes, build) =>
    Promise.resolve(build(1, []).stats),
};
/** `clock` is the actor's own, for a test that lets time go by. */
function room(clock = { now: NOW }): GameActor {
  return new GameActor(
    GAME,
    hydrateGame({ rows: 1, cols: 2, blocks: [], solution: ["A", "B"] }, null),
    persistence,
    () => new Date(clock.now),
    { flushIntervalMs: 600_000 },
  );
}
function socket(userId: string) {
  const frames: ServerMessage[] = [];
  const connection: Connection = {
    userId,
    role: "solver",
    send: (frame) => void frames.push(frame),
  };
  return { connection, frames };
}
function phones(result: AlertResult = { as: "sent" }) {
  const alerts: AlertRequest[] = [];
  const messages: DataMessage[] = [];
  return {
    alerts,
    messages,
    senders: {
      apple: {
        alert: (one: AlertRequest) => {
          alerts.push(one);
          return Promise.resolve(result);
        },
      },
      google: {
        send: (one: DataMessage) => {
          messages.push(one);
          return Promise.resolve(result);
        },
      },
    },
  };
}

let said: string[];
beforeEach(() => {
  said = [];
  for (const how of ["log", "warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...all: unknown[]) => {
      said.push(all.map(String).join(" "));
    });
});
afterEach(() => vi.restoreAllMocks());

describe("somebody with the room open", () => {
  it("is told on every connection of theirs, and just come in, no phone is sent anything", async () => {
    const actor = room();
    const [laptop, tablet] = [socket(LEON), socket(LEON)];
    actor.addConnection(laptop.connection);
    actor.addConnection(tablet.connection);
    const { senders, alerts, messages } = phones();
    expect(await tellAsk(actor, senders, ASK, () => NOW)).toEqual({
      ...NOBODY,
      told: true,
    });
    expect(laptop.frames).toEqual([NOTICE]);
    expect(tablet.frames).toEqual([NOTICE]);
    expect([...alerts, ...messages]).toEqual([]);
  });

  it("is told there and on their phones once two minutes have gone by with nothing from them", async () => {
    const clock = { now: NOW };
    const actor = room(clock);
    const laptop = socket(LEON);
    actor.addConnection(laptop.connection);
    const both = { ...NOBODY, told: true, sent: 2 };
    const here = { ...NOBODY, told: true };
    const after = async (ms: number) => {
      clock.now += ms;
      return tellAsk(actor, phones().senders, ASK, () => clock.now);
    };
    expect(await after(2 * 60_000 - 1)).toEqual(here);
    expect(await after(1)).toEqual(both);
    // A heartbeat says that the connection is alive, and not that anybody is there.
    actor.heard(laptop.connection);
    expect(await after(0)).toEqual(both);
    actor.acted(laptop.connection);
    expect(await after(2 * 60_000 - 1)).toEqual(here);
    expect(await after(1)).toEqual(both);
    // The room is told every time.
    expect(laptop.frames).toEqual(Array(5).fill(NOTICE));
  });

  it("is spared their phones by any one connection in use, and by no closed one or anybody else's", async () => {
    const clock = { now: NOW };
    const actor = room(clock);
    const [laptop, tablet, greg] = [socket(LEON), socket(LEON), socket(GREG)];
    for (const one of [laptop, tablet, greg])
      actor.addConnection(one.connection);
    clock.now += 3 * 60_000;
    actor.acted(greg.connection);
    const { senders } = phones();
    const sent = async () =>
      (await tellAsk(actor, senders, ASK, () => clock.now)).sent;
    expect(await sent()).toBe(2);
    actor.acted(tablet.connection);
    expect(await sent()).toBe(0);
    actor.removeConnection(tablet.connection);
    expect(await sent()).toBe(2);
  });

  it("INV-6: nobody else's connection hears, whoever asked and a TV included, and the clue's words stay out of it", async () => {
    const actor = room();
    const [leon, greg, maya] = [socket(LEON), socket(GREG), socket(MAYA)];
    for (const one of [leon, greg, maya]) actor.addConnection(one.connection);
    const tv: ServerMessage[] = [];
    const seat: SeatConnection = {
      seatId: "s1",
      socketId: "s1-1",
      send: (frame) => void tv.push(frame),
      close: () => undefined,
      reread: () => Promise.resolve(),
    };
    actor.addSeat(seat, false);
    tv.length = 0;
    for (const one of [leon, greg, maya]) one.frames.length = 0;
    await tellAsk(actor, phones().senders, ASK, () => NOW);
    expect(leon.frames).toEqual([NOTICE]);
    expect([...greg.frames, ...maya.frames, ...tv]).toEqual([]);
    expect(JSON.stringify(leon.frames)).not.toContain("SECRET");
  });

  it("is told of one they muted, which comes with no phones", async () => {
    const actor = room();
    const leon = socket(LEON);
    actor.addConnection(leon.connection);
    const muted = { ...ASK, devices: [] };
    expect((await tellAsk(actor, {}, muted, () => NOW)).told).toBe(true);
    expect(leon.frames).toEqual([NOTICE]);
  });
});

describe("an ask that is sent again, to a browser that was too new the first time", () => {
  it("says nothing in the room, where it was told already, and still spares somebody who is at it", async () => {
    const clock = { now: NOW };
    const actor = room(clock);
    const laptop = socket(LEON);
    actor.addConnection(laptop.connection);
    const again = { ...ASK, again: true };
    const send = () => tellAsk(actor, phones().senders, again, () => clock.now);
    expect(await send()).toEqual(NOBODY);
    clock.now += 3 * 60_000;
    expect(await send()).toEqual({ ...NOBODY, sent: 2 });
    expect(laptop.frames).toEqual([]);
  });
});

describe("somebody without the room open", () => {
  it("is sent the vectors' payload on each phone, the room asleep", async () => {
    const { senders, alerts, messages } = phones();
    expect(await tellAsk(null, senders, ASK, () => NOW)).toEqual({
      ...NOBODY,
      sent: 2,
    });
    const { payload } = askNotification(ASK.ask);
    expect(alerts).toEqual([
      {
        ...iphone,
        body: JSON.stringify(payload),
        collapseId: GAME,
        expiration: Date.parse("2026-12-28T00:00:00.000Z") / 1000,
      },
    ]);
    expect(messages).toEqual([
      {
        token: droid.token,
        data: askNotificationForAndroid(ASK.ask).data,
        priority: "HIGH",
        ttlS: 3 * 60 * 60,
      },
    ]);
  });

  it("is sent it in a browser too, which one that makes no sound does not hurry", async () => {
    const requests: WebRequest[] = [];
    const web = {
      site: "https://crossy.party",
      send: (request: WebRequest) => {
        requests.push(request);
        return Promise.resolve({ as: "sent" as const });
      },
    };
    const quiet = { ...ASK.ask, sounds: false };
    const asked = { ...ASK, ask: quiet, devices: [browser] };
    const { senders, messages } = phones();
    expect(await tellAsk(null, { ...senders, web }, asked, () => NOW)).toEqual({
      ...NOBODY,
      sent: 1,
    });
    expect(messages).toEqual([]);
    const { message, topic } = askNotificationForWeb(quiet, web.site);
    expect(requests).toEqual([
      {
        device: browser,
        body: JSON.stringify(message),
        topic,
        urgency: "normal",
        ttlS: 3 * 60 * 60,
      },
    ]);
  });

  it("is sent it on the phone beside a device this session does not know", async () => {
    const { senders, alerts } = phones();
    const { gameId, ...words } = ASK.ask;
    const asked = readAskToTell(gameId, {
      userId: LEON,
      by: GREG,
      ...words,
      devices: [{ platform: "watch", token: "x" }, iphone],
    })!;
    expect(await tellAsk(null, senders, asked, () => NOW)).toEqual({
      ...NOBODY,
      sent: 1,
      failed: 1,
    });
    expect(alerts).toHaveLength(1);
  });

  it("is sent it while others are in the room, who hear nothing", async () => {
    const actor = room();
    const greg = socket(GREG);
    actor.addConnection(greg.connection);
    const { senders } = phones();
    expect((await tellAsk(actor, senders, ASK, () => NOW)).sent).toBe(2);
    expect(greg.frames).toEqual([]);
  });

  it("names the tokens that are gone, and logs a code and a count and nothing that was sent", async () => {
    const gone = phones({ as: "dead" });
    expect(await tellAsk(null, gone.senders, ASK, () => NOW)).toEqual({
      ...NOBODY,
      dead: [iphone.token, droid.token],
    });
    const broken = phones({ as: "failed", why: "500 InternalServerError" });
    expect(await tellAsk(null, broken.senders, ASK, () => NOW)).toEqual({
      ...NOBODY,
      failed: 2,
    });
    expect(said).toEqual(["ask push failed: 500 InternalServerError: 2"]);
  });
});

it("INV-4: a puzzle that has just ended is told to nobody and sent to nobody", async () => {
  const actor = room();
  const leon = socket(LEON);
  actor.addConnection(leon.connection);
  await actor.abandon(GREG);
  leon.frames.length = 0;
  const { senders, alerts } = phones();
  expect(await tellAsk(actor, senders, ASK, () => NOW)).toEqual(NOBODY);
  actor.removeConnection(leon.connection);
  expect(await tellAsk(actor, senders, ASK, () => NOW)).toEqual(NOBODY);
  expect([...leon.frames, ...alerts]).toEqual([]);
});

describe("the API's request, read", () => {
  const { gameId, ...words } = ASK.ask;
  const body = { userId: LEON, by: GREG, ...words, devices: ASK.devices };

  it("is one ask, its words and up to ten phones and ten browsers, or none", () => {
    expect(readAskToTell(gameId, body)).toEqual(ASK);
    // `body` is what an API from before a filled clue could be asked about sends.
    expect(readAskToTell(gameId, { ...body, wasFilled: true })).toEqual({
      ...ASK,
      wasFilled: true,
    });
    expect(readAskToTell(gameId, { ...body, again: true })).toEqual({
      ...ASK,
      again: true,
    });
    expect(readAskToTell(gameId, { ...body, body: null, devices: [] })).toEqual(
      { ...ASK, ask: { ...ASK.ask, body: null }, devices: [] },
    );
  });

  it("is refused whole when any of it is not", () => {
    for (const wrong of [
      null,
      { ...body, userId: "x" },
      { ...body, by: undefined },
      { ...body, clue: { number: 36, direction: "Down" } },
      { ...body, askedAt: "yesterday" },
      { ...body, title: "" },
      { ...body, body: 7 },
      { ...body, sounds: "on" },
      { ...body, wasFilled: "yes" },
      { ...body, devices: undefined },
      { ...body, again: "yes" },
      { ...body, devices: Array.from({ length: 21 }, () => iphone) },
    ])
      expect(readAskToTell(gameId, wrong), JSON.stringify(wrong)).toBeNull();
    // It goes into Apple's headers.
    expect(readAskToTell("x\r\ny", body)).toBeNull();
  });
});
