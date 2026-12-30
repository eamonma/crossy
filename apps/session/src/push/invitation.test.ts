// An invitation as a notification (PROTOCOL.md section 12d, "Notifications"): the request to Apple, what
// is made of each answer, and what is logged. The payload itself is vectors/crews/notification.json's. A
// fake transport stands in for Apple, so nothing leaves the process.
import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  crewNotification,
  crewNotificationForAndroid,
  crewNotificationForWeb,
} from "@crossy/protocol";
import type { InvitationToSend, WebDevice } from "@crossy/protocol";
import { ApnsAdapter } from "./apns";
import type { AlertResult, Http2Transport } from "./apns";
import type { DataMessage } from "./fcm";
import { readInvitationPush, sendInvitation } from "./invitation";
import { ATTEMPT_WAIT_MS } from "./phones";
import type { WebRequest } from "./webpush";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const CREDS = {
  teamId: "TEAM123456",
  keyId: "KEY7654321",
  privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  bundleId: "com.eamonma.Crossy",
};
const phone = (n: number, environment = "production" as const) => ({
  token: `${n}`.padStart(64, "0"),
  environment,
});
const INVITATION: InvitationToSend = {
  invitationId: "a1000000-0000-4000-8000-000000000001",
  kind: "puzzle",
  crewId: "c1000000-0000-4000-8000-000000000001",
  gameId: "b1000000-0000-4000-8000-000000000001",
  askedAt: "2026-12-23T20:00:00.000Z",
  title: "SECRET started SECRET",
  body: "SECRET",
};

const ROOM = "d1000000-0000-4000-8000-000000000001";
const browser: WebDevice = {
  platform: "web",
  token: "https://web.push.apple.com/SECRETADDRESS",
  keys: {
    p256dh:
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  },
};
/** A kind of device this session has not heard of. */
const later = { platform: "watch", token: "SECRETWATCH" };

type Answer = { status: number; body: string } | Error | "never";
interface Sent {
  host: string;
  headers: Record<string, string>;
  body: string;
}
/** Apple, answering each request in turn; the last answer stands for the rest. */
function apple(...answers: Answer[]) {
  const sent: Sent[] = [];
  const closed: string[] = [];
  const transport: Http2Transport = {
    post(host, _path, headers, body) {
      const answer = answers[Math.min(sent.length, answers.length - 1)]!;
      sent.push({ host, headers, body });
      if (answer === "never") return new Promise(() => {});
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer);
    },
    renew: (host) => void closed.push(host),
  };
  return { adapter: new ApnsAdapter(CREDS, transport), sent, closed };
}
const OK = { status: 200, body: "" };
const no = (status: number, reason: string) => ({
  status,
  body: JSON.stringify({ reason }),
});

let said: string[];
beforeEach(() => {
  said = [];
  for (const how of ["log", "warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...all: unknown[]) => {
      said.push(all.map(String).join(" "));
    });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the request to Apple", () => {
  it("is an alert under the app's own topic, collapsed by invitation, with the vectors' payload", async () => {
    const { adapter, sent } = apple(OK);
    const devices = [
      phone(1),
      { token: "ab".repeat(32), environment: "sandbox" as const },
    ];
    expect(
      await sendInvitation({ apple: adapter }, INVITATION, devices),
    ).toEqual({
      sent: 2,
      failed: 0,
      dead: [],
    });
    const { payload, expiresAt } = crewNotification(INVITATION);
    expect(sent.map(({ host }) => host)).toEqual([
      "api.push.apple.com",
      "api.sandbox.push.apple.com",
    ]);
    for (const [i, { headers, body }] of sent.entries()) {
      const { authorization, ...rest } = headers;
      expect(authorization).toMatch(/^bearer /);
      expect(rest).toEqual({
        ":method": "POST",
        ":path": `/3/device/${devices[i]!.token}`,
        "apns-topic": "com.eamonma.Crossy",
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Date.parse(expiresAt) / 1000),
        "apns-collapse-id": INVITATION.invitationId,
      });
      expect(JSON.parse(body)).toEqual(payload);
    }
  });
});

describe("what comes back", () => {
  it("names the tokens Apple says are gone, and those alone", async () => {
    const answers = [
      OK,
      no(410, "Unregistered"),
      no(400, "BadDeviceToken"),
      no(400, "DeviceTokenNotForTopic"),
      no(403, "InvalidProviderToken"),
      no(413, "PayloadTooLarge"),
    ];
    const { adapter } = apple(...answers);
    const devices = answers.map((_, i) => phone(i));
    expect(
      await sendInvitation({ apple: adapter }, INVITATION, devices),
    ).toEqual({
      sent: 1,
      failed: 2,
      dead: [phone(1).token, phone(2).token, phone(3).token],
    });
  });

  it("asks Apple again about a token that was gone: the same phone can come back with it", async () => {
    const { adapter, sent } = apple(no(410, "Unregistered"), OK);
    await sendInvitation({ apple: adapter }, INVITATION, [phone(1)]);
    const again = await sendInvitation({ apple: adapter }, INVITATION, [
      phone(1),
    ]);
    expect(again).toEqual({ sent: 1, failed: 0, dead: [] });
    expect(sent).toHaveLength(2);
    expect(adapter.isDead(phone(1).token)).toBe(false);
  });

  it("sends once more over a new connection when the first broke, and then lets it go", async () => {
    const once = apple(new Error("read ECONNRESET"), OK);
    expect(
      await sendInvitation({ apple: once.adapter }, INVITATION, [phone(1)]),
    ).toEqual({
      sent: 1,
      failed: 0,
      dead: [],
    });
    expect(once.closed).toEqual(["api.push.apple.com"]);
    expect(once.sent[0]!.headers["apns-collapse-id"]).toBe(
      once.sent[1]!.headers["apns-collapse-id"],
    );

    const never = apple(new Error("read ECONNRESET"));
    expect(
      await sendInvitation({ apple: never.adapter }, INVITATION, [phone(1)]),
    ).toEqual({ sent: 0, failed: 1, dead: [] });
    expect(never.sent).toHaveLength(2);
  });

  it("does not wait for ever on a connection that says nothing", async () => {
    vi.useFakeTimers();
    const { adapter, sent } = apple("never");
    const result = sendInvitation({ apple: adapter }, INVITATION, [phone(1)]);
    await vi.advanceTimersByTimeAsync(2 * ATTEMPT_WAIT_MS);
    expect(await result).toEqual({ sent: 0, failed: 1, dead: [] });
    expect(sent).toHaveLength(2);
  });

  it("answers a refusal once: Apple has said no", async () => {
    const { adapter, sent } = apple(no(500, "InternalServerError"));
    await sendInvitation({ apple: adapter }, INVITATION, [phone(1)]);
    expect(sent).toHaveLength(1);
  });

  it("logs a code and a count, and never a token, a name or a title", async () => {
    const { adapter } = apple(
      no(403, "InvalidProviderToken"),
      no(403, "InvalidProviderToken"),
      { status: 502, body: `<html>${phone(1).token} SECRET</html>` },
      new Error(`cannot reach ${phone(1).token} SECRET`),
    );
    await sendInvitation(
      { apple: adapter },
      INVITATION,
      [1, 2, 3, 4].map((n) => phone(n)),
    );
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("403 InvalidProviderToken: 2");
    expect(said[0]).toContain("502: 1");
    expect(said[0]).toContain("no connection: 1");
    expect(said[0]).not.toMatch(/SECRET|0{20}|a1000000|c1000000/);
  });

  it("says nothing when nothing went wrong", async () => {
    const { adapter } = apple(OK);
    await sendInvitation({ apple: adapter }, INVITATION, [phone(1)]);
    expect(said).toEqual([]);
  });
});

describe("an Android phone", () => {
  const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" as const };
  const NOW = Date.parse("2026-12-23T21:00:00.000Z");
  const firebase = (...results: AlertResult[]) => {
    const messages: [DataMessage, number][] = [];
    return {
      messages,
      google: {
        send: (message: DataMessage, waitMs: number) =>
          Promise.resolve(
            results[messages.push([message, waitMs]) - 1] ?? {
              as: "sent" as const,
            },
          ),
      },
    };
  };

  it("is sent the vectors' data, to wake it, until the notification is worth nothing", async () => {
    const { google, messages } = firebase();
    const { adapter, sent } = apple(OK);
    expect(
      await sendInvitation(
        { apple: adapter, google },
        INVITATION,
        [phone(1), droid],
        () => NOW,
      ),
    ).toEqual({ sent: 2, failed: 0, dead: [] });
    expect(sent).toHaveLength(1);
    expect(messages).toEqual([
      [
        {
          token: droid.token,
          data: crewNotificationForAndroid(INVITATION).data,
          priority: "HIGH",
          ttlS: 3 * 60 * 60,
        },
        ATTEMPT_WAIT_MS,
      ],
    ]);
  });

  it("is counted, forgotten and logged with the iPhones", async () => {
    const { google } = firebase(
      { as: "dead" },
      { as: "failed", why: "403 SENDER_ID_MISMATCH" },
    );
    const { adapter } = apple(no(403, "InvalidProviderToken"));
    expect(
      await sendInvitation({ apple: adapter, google }, INVITATION, [
        droid,
        { ...droid, token: "fJq3:other" },
        phone(1),
      ]),
    ).toEqual({ sent: 0, failed: 2, dead: [droid.token] });
    expect(said).toEqual([
      "invitation push failed: 403 SENDER_ID_MISMATCH: 1, 403 InvalidProviderToken: 1",
    ]);
  });

  it("is sent nothing without Google's key, and nor is an iPhone without Apple's; neither is a failure", async () => {
    const { google } = firebase();
    const devices = [phone(1), droid];
    const one = { sent: 1, failed: 0, dead: [] };
    const { adapter } = apple(OK);
    expect(
      await sendInvitation({ apple: adapter }, INVITATION, devices),
    ).toEqual(one);
    expect(await sendInvitation({ google }, INVITATION, devices)).toEqual(one);
    expect(said).toEqual([]);
  });

  it("INV-6: is sent a name, a title, a crew's name and three ids", async () => {
    const { google, messages } = firebase();
    await sendInvitation({ google }, INVITATION, [droid]);
    expect(Object.keys(messages[0]![0].data).sort()).toEqual([
      "about",
      "body",
      "crewId",
      "gameId",
      "id",
      "kind",
      "title",
    ]);
  });
});

describe("a browser", () => {
  const NOW = Date.parse("2026-12-23T21:00:00.000Z");
  const SITE = "https://crossy.party";
  const makers = (...results: AlertResult[]) => {
    const requests: [WebRequest, number][] = [];
    return {
      requests,
      web: {
        site: SITE,
        send: (request: WebRequest, waitMs: number) =>
          Promise.resolve(
            results[requests.push([request, waitMs]) - 1] ?? {
              as: "sent" as const,
            },
          ),
      },
    };
  };

  it("is sent the vectors' message at its own address, and is no Android phone", async () => {
    const { web, requests } = makers();
    const google = { send: vi.fn() };
    const { adapter, sent } = apple(OK);
    expect(
      await sendInvitation(
        { apple: adapter, google, web },
        INVITATION,
        [phone(1), browser],
        () => NOW,
      ),
    ).toEqual({ sent: 2, failed: 0, dead: [] });
    expect(sent).toHaveLength(1);
    expect(google.send).not.toHaveBeenCalled();
    const { message, topic } = crewNotificationForWeb(INVITATION, SITE);
    expect(requests).toEqual([
      [
        {
          device: browser,
          body: JSON.stringify(message),
          topic,
          urgency: "high",
          ttlS: 3 * 60 * 60,
        },
        ATTEMPT_WAIT_MS,
      ],
    ]);
  });

  it("is counted, forgotten and logged with the phones, its address in no log", async () => {
    const { web } = makers({ as: "dead" }, { as: "failed", why: "403" });
    expect(
      await sendInvitation({ web }, INVITATION, [
        browser,
        { ...browser, token: `${browser.token}2` },
      ]),
    ).toEqual({ sent: 0, failed: 1, dead: [browser.token] });
    expect(said).toEqual(["invitation push failed: 403: 1"]);
  });

  it("is sent nothing without the key pair, which is no failure", async () => {
    const google = { send: vi.fn() };
    const { adapter } = apple(OK);
    expect(
      await sendInvitation({ apple: adapter, google }, INVITATION, [
        browser,
        phone(1),
      ]),
    ).toEqual({ sent: 1, failed: 0, dead: [] });
    expect(google.send).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });
});

describe("a device from an API that is newer than this", () => {
  it("costs the iPhone beside it nothing: it is left out and has failed", async () => {
    const push = readInvitationPush({
      ...INVITATION,
      devices: [later, phone(1)],
    })!;
    expect(push).toEqual({
      invitation: INVITATION,
      devices: [null, phone(1)],
    });
    const { adapter, sent } = apple(OK);
    expect(
      await sendInvitation({ apple: adapter }, push.invitation, push.devices),
    ).toEqual({ sent: 1, failed: 1, dead: [] });
    expect(sent).toHaveLength(1);
    expect(said).toEqual(["invitation push failed: unknown device: 1"]);
  });
});

describe("the API's request, read", () => {
  const body = { ...INVITATION, devices: [phone(1)] };

  it("is one invitation, its words and up to ten phones and ten browsers", () => {
    expect(readInvitationPush(body)).toEqual({
      invitation: INVITATION,
      devices: [phone(1)],
    });
    const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" };
    expect(
      readInvitationPush({ ...body, devices: [phone(1), droid] })?.devices,
    ).toEqual([phone(1), droid]);
    const question = { ...body, kind: "crew", gameId: null, body: null };
    expect(readInvitationPush(question)?.invitation.gameId).toBeNull();
    const wait = { ...body, kind: "wait", gameId: null, waitingRoomId: ROOM };
    expect(readInvitationPush(wait)?.invitation).toEqual({
      ...INVITATION,
      kind: "wait",
      gameId: null,
      waitingRoomId: ROOM,
    });
    // An API may send the field with the other kinds, as null.
    expect(readInvitationPush({ ...body, waitingRoomId: null })).not.toBeNull();
  });

  it("leaves out an address that is no maker's, which it would otherwise call", () => {
    const token = "https://169.254.169.254/latest/meta-data";
    expect(
      readInvitationPush({
        ...body,
        devices: [{ ...browser, token }, browser, { token: "../x" }],
      }),
    ).toEqual({ invitation: INVITATION, devices: [null, browser, null] });
  });

  it("is refused whole when any of it is not", () => {
    for (const wrong of [
      null,
      { ...body, invitationId: "x\r\ny" },
      { ...body, crewId: undefined },
      { ...body, kind: "tournament" },
      { ...body, gameId: null },
      { ...body, kind: "wait", waitingRoomId: ROOM },
      { ...body, kind: "wait", gameId: null },
      { ...body, kind: "wait", gameId: null, waitingRoomId: "../x" },
      { ...body, waitingRoomId: ROOM },
      { ...body, askedAt: "yesterday" },
      { ...body, title: "" },
      { ...body, body: 7 },
      { ...body, devices: [] },
      { ...body, devices: "all" },
      { ...body, devices: Array.from({ length: 21 }, (_, n) => phone(n)) },
    ])
      expect(readInvitationPush(wrong), JSON.stringify(wrong)).toBeNull();
  });
});
