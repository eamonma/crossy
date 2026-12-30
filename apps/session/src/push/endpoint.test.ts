// `POST /internal/push/invitation` and `POST /internal/games/{id}/asked` over the session's real listeners
// (DESIGN.md section 6, D39 and D45). Neither reads a table, so the pool here connects to nothing.
import { afterEach, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { createFakeAuthProvider } from "@crossy/auth";
import { createSessionServer } from "../server";
import type { SessionServer, SessionServerConfig } from "../server";
import type { AlertRequest, AlertResult } from "./apns";
import type { DataMessage } from "./fcm";

const BEARER = "the-internal-secret";
const phone = (n: number) => ({
  token: `${n}`.padStart(160, "0"),
  environment: "production",
});
const BODY = {
  invitationId: "a1000000-0000-4000-8000-000000000001",
  kind: "puzzle",
  crewId: "c1000000-0000-4000-8000-000000000001",
  gameId: "b1000000-0000-4000-8000-000000000001",
  askedAt: "2026-12-23T20:00:00.000Z",
  title: "Maya started Tuesday Mini",
  body: "Sunday crew",
  devices: [phone(1), phone(2)],
};

let server: SessionServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start(over: Partial<SessionServerConfig>): Promise<string> {
  server = await createSessionServer({
    authPort: await createFakeAuthProvider(),
    pool: new Pool({ connectionString: "postgres://127.0.0.1:1/none" }),
    internalBearer: BEARER,
    ...over,
  });
  return server.url.replace(/^ws:/, "http:");
}
const ask = (
  base: string,
  body: unknown,
  bearer: string | null = BEARER,
  path = "/internal/push/invitation",
): Promise<Response> =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearer !== null && { authorization: `Bearer ${bearer}` }),
    },
    body: JSON.stringify(body),
  });
function apple(...results: AlertResult[]) {
  const sent: AlertRequest[] = [];
  return {
    sent,
    phones: {
      apple: {
        alert: (request: AlertRequest): Promise<AlertResult> =>
          Promise.resolve(results[sent.push(request) - 1] ?? { as: "sent" }),
      },
    },
  };
}

describe("an invitation, sent to a phone", () => {
  it("goes to each phone, and answers what became of them", async () => {
    const { phones, sent } = apple({ as: "sent" }, { as: "dead" });
    const res = await ask(await start({ phones }), BODY);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 1,
      failed: 0,
      dead: [phone(2).token],
    });
    expect(sent.map(({ token }) => token)).toEqual(
      BODY.devices.map(({ token }) => token),
    );
  });

  it("goes to an Android phone through Google", async () => {
    const { phones, sent } = apple();
    const messages: DataMessage[] = [];
    const google = {
      send: (message: DataMessage): Promise<AlertResult> => {
        messages.push(message);
        return Promise.resolve({ as: "dead" });
      },
    };
    const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" };
    const res = await ask(await start({ phones: { ...phones, google } }), {
      ...BODY,
      devices: [phone(1), droid],
    });
    expect(await res.json()).toEqual({
      sent: 1,
      failed: 0,
      dead: [droid.token],
    });
    expect(sent.map(({ token }) => token)).toEqual([phone(1).token]);
    expect(messages.map(({ token }) => token)).toEqual([droid.token]);
  });

  it("takes the longest words there are, for ten phones", async () => {
    const { phones } = apple();
    const res = await ask(await start({ phones }), {
      ...BODY,
      title: "👩‍👩‍👧".repeat(80),
      body: "👩‍👩‍👧".repeat(40),
      devices: Array.from({ length: 10 }, (_, n) => phone(n)),
    });
    expect(await res.json()).toEqual({ sent: 10, failed: 0, dead: [] });
  });

  it("takes ten phones and ten browsers with the longest addresses there are", async () => {
    const { phones } = apple();
    const web = {
      site: "https://crossy.party",
      send: (): Promise<AlertResult> => Promise.resolve({ as: "sent" }),
    };
    const browser = (n: number) => ({
      platform: "web",
      token: `https://web.push.apple.com/${n}`.padEnd(2048, "a"),
      keys: {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
    });
    const ten = Array.from({ length: 10 }, (_, n) => n);
    const res = await ask(await start({ phones: { ...phones, web } }), {
      ...BODY,
      title: "👩‍👩‍👧".repeat(80),
      devices: [...ten.map(phone), ...ten.map(browser)],
    });
    expect(await res.json()).toEqual({ sent: 20, failed: 0, dead: [] });
  });

  it("goes to an iPhone beside a device from the future", async () => {
    const { phones, sent } = apple();
    const res = await ask(await start({ phones }), {
      ...BODY,
      devices: [{ platform: "watch", token: "x", face: 3 }, phone(1)],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, failed: 1, dead: [] });
    expect(sent.map(({ token }) => token)).toEqual([phone(1).token]);
  });

  it("sends nothing without either key, and says that nothing was sent", async () => {
    const res = await ask(await start({}), BODY);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, failed: 0, dead: [] });
  });

  it("refuses a body that is not an invitation", async () => {
    const { phones, sent } = apple();
    const base = await start({ phones });
    for (const body of [null, {}, { ...BODY, devices: [] }])
      expect((await ask(base, body)).status).toBe(400);
    expect(sent).toEqual([]);
  });

  it("is on the private listener alone, behind the same bearer", async () => {
    const { phones, sent } = apple();
    const base = await start({ phones });
    expect((await ask(base, BODY, null)).status).toBe(401);
    expect((await ask(base, BODY, "wrong")).status).toBe(403);
    await server!.close();
    const split = await start({ phones, internalPort: 0 });
    expect((await ask(split, BODY)).status).toBe(404);
    expect(sent).toEqual([]);
  });
});

describe("an ask about a clue, in a room that is asleep", () => {
  const PATH = `/internal/games/${BODY.gameId}/asked`;
  const ASKED = {
    userId: "a1000000-0000-4000-8000-000000000001",
    by: "a1000000-0000-4000-8000-000000000002",
    clue: { number: 36, direction: "down" },
    askedAt: "2026-12-27T20:00:00.000Z",
    title: "Greg asked you about 36 Down",
    body: "Sharp turn",
    sounds: true,
    devices: BODY.devices,
  };

  it("goes to each phone, wakes no room, and answers what became of them", async () => {
    const { phones, sent } = apple({ as: "sent" }, { as: "dead" });
    const base = await start({ phones });
    const res = await ask(base, ASKED, BEARER, PATH);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      told: false,
      sent: 1,
      failed: 0,
      dead: [phone(2).token],
    });
    expect(sent.map(({ collapseId }) => collapseId)).toEqual([
      BODY.gameId,
      BODY.gameId,
    ]);
    expect(server!.liveActorCount()).toBe(0);
  });

  it("is sent to nobody with no phones, for somebody who muted it", async () => {
    const { phones, sent } = apple();
    const muted = { ...ASKED, devices: [] };
    const res = await ask(await start({ phones }), muted, BEARER, PATH);
    expect(await res.json()).toEqual({
      told: false,
      sent: 0,
      failed: 0,
      dead: [],
    });
    expect(sent).toEqual([]);
  });

  it("refuses a body that is not one, and a room that is not an id", async () => {
    const base = await start({});
    for (const body of [null, {}, { ...ASKED, clue: {} }])
      expect((await ask(base, body, BEARER, PATH)).status).toBe(400);
    const odd = "/internal/games/x/asked";
    expect((await ask(base, ASKED, BEARER, odd)).status).toBe(400);
  });

  it("is on the private listener alone, behind the same bearer", async () => {
    const base = await start({});
    expect((await ask(base, ASKED, null, PATH)).status).toBe(401);
    expect((await ask(base, ASKED, "wrong", PATH)).status).toBe(403);
    await server!.close();
    const split = await start({ internalPort: 0 });
    expect((await ask(split, ASKED, BEARER, PATH)).status).toBe(404);
  });
});
