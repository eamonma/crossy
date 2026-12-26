// The Firebase sender (PROTOCOL.md section 12d, "Notifications"): the sign-in with a service account, the
// request, and what is made of each answer. A fake fetch stands in for Google, so nothing leaves the
// process.
import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  FcmAdapter,
  SIGN_IN_AGAIN_MS,
  fcmFrom,
  readFcmCredentials,
} from "./fcm";
import type { DataMessage } from "./fcm";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const CREDS = {
  projectId: "crossy-test",
  clientEmail: "sender@crossy-test.iam.gserviceaccount.com",
  privateKeyPem: PEM,
};
const NOW = Date.parse("2026-12-23T20:00:00.000Z");
const WAIT_MS = 4_000;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL =
  "https://fcm.googleapis.com/v1/projects/crossy-test/messages:send";

const message = (over: Partial<DataMessage> = {}): DataMessage => ({
  token: "fJq3xT0kR2m_Zb-9aLwQeY",
  data: { about: "invitation", title: "SECRET" },
  priority: "HIGH",
  ttlS: 14_400,
  ...over,
});

type Answer = [status: number, body: unknown] | Error | "never";
const OK: Answer = [200, { name: "projects/crossy-test/messages/1" }];
const no = (status: number, code: string, detail?: string): Answer => [
  status,
  {
    error: {
      code: status,
      message: "SECRET",
      status: code,
      details: detail && [
        {
          "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
          errorCode: detail,
        },
      ],
    },
  },
];

/** Google: sign-ins answered in turn by `signIns`, messages by `answers`; the last stands for the rest. */
function google(answers: Answer[], signIns: Answer[] = []) {
  let now = NOW;
  let given = 0;
  const tokens: URLSearchParams[] = [];
  const sent: { url: string; authorization: string; body: unknown }[] = [];
  const reply = (answer: Answer, init: RequestInit): Promise<Response> => {
    if (answer === "never")
      return new Promise((_, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    if (answer instanceof Error) return Promise.reject(answer);
    const [status, body] = answer;
    return Promise.resolve(
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
      }),
    );
  };
  const fetchImpl = vi.fn((url: string, init: RequestInit) => {
    if (url === TOKEN_URL) {
      tokens.push(init.body as URLSearchParams);
      const answer = signIns[Math.min(tokens.length, signIns.length) - 1];
      return reply(
        answer ?? [
          200,
          { access_token: `ya29.${(given += 1)}`, expires_in: 3599 },
        ],
        init,
      );
    }
    sent.push({
      url,
      authorization: (init.headers as Record<string, string>)["authorization"]!,
      body: JSON.parse(init.body as string),
    });
    return reply(answers[Math.min(sent.length, answers.length) - 1]!, init);
  });
  const adapter = new FcmAdapter(
    CREDS,
    fetchImpl as unknown as typeof fetch,
    () => now,
  );
  return { adapter, tokens, sent, wait: (ms: number) => void (now += ms) };
}

describe("the request to Firebase", () => {
  it("is a data message to one installation, with a priority and a time to live, and no notification", async () => {
    const { adapter, sent } = google([OK]);
    expect(await adapter.send(message(), WAIT_MS)).toEqual({ as: "sent" });
    expect(sent).toEqual([
      {
        url: SEND_URL,
        authorization: "Bearer ya29.1",
        body: {
          message: {
            fid: "fJq3xT0kR2m_Zb-9aLwQeY",
            data: { about: "invitation", title: "SECRET" },
            android: { priority: "HIGH", ttl: "14400s" },
          },
        },
      },
    ]);
  });

  it("keeps the time to live within what Firebase takes", async () => {
    const { adapter, sent } = google([OK]);
    for (const ttlS of [-5, 1.9, 9_999_999])
      await adapter.send(message({ ttlS }), WAIT_MS);
    expect(
      sent.map(
        ({ body }) =>
          (body as { message: { android: { ttl: string } } }).message.android
            .ttl,
      ),
    ).toEqual(["0s", "1s", "2419200s"]);
  });
});

describe("signing in", () => {
  it("is a JWT signed RS256 by the service account, for messaging alone and an hour", async () => {
    const { adapter, tokens } = google([OK]);
    await adapter.send(message(), WAIT_MS);
    expect(tokens[0]!.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer",
    );
    const [header, claims, signature] = tokens[0]!.get("assertion")!.split(".");
    const read = (part: string): unknown =>
      JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    expect(read(header!)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(read(claims!)).toEqual({
      iss: CREDS.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: TOKEN_URL,
      iat: NOW / 1000,
      exp: NOW / 1000 + 3600,
    });
    expect(
      createVerify("RSA-SHA256")
        .update(`${header}.${claims}`)
        .verify(publicKey, Buffer.from(signature!, "base64url")),
    ).toBe(true);
  });

  it("is once for ten phones at one moment, and again before the hour is out", async () => {
    const { adapter, tokens, sent, wait } = google([OK]);
    await Promise.all(
      Array.from({ length: 10 }, () => adapter.send(message(), WAIT_MS)),
    );
    expect(tokens).toHaveLength(1);
    wait(3599_000 - SIGN_IN_AGAIN_MS - 1);
    await adapter.send(message(), WAIT_MS);
    expect(tokens).toHaveLength(1);
    wait(1);
    await adapter.send(message(), WAIT_MS);
    expect(tokens).toHaveLength(2);
    expect(sent.at(-1)!.authorization).toBe("Bearer ya29.2");
  });

  it("is tried afresh by the next message after it fails", async () => {
    const refused = [400, { error: "invalid_grant", error_description: "x" }];
    const { adapter, tokens, sent } = google(
      [OK],
      [
        refused as Answer,
        [200, { access_token: "ya29.good", expires_in: 3599 }],
      ],
    );
    expect(await adapter.send(message(), WAIT_MS)).toEqual({
      as: "failed",
      why: "sign-in 400 invalid_grant",
    });
    expect(sent).toEqual([]);
    expect(await adapter.send(message(), WAIT_MS)).toEqual({ as: "sent" });
    expect(tokens).toHaveLength(2);
  });

  it("is done again when Google stops taking what it gave", async () => {
    const { adapter, tokens } = google([no(401, "UNAUTHENTICATED"), OK]);
    expect(await adapter.send(message(), WAIT_MS)).toEqual({
      as: "failed",
      why: "401 UNAUTHENTICATED",
    });
    expect(await adapter.send(message(), WAIT_MS)).toEqual({ as: "sent" });
    expect(tokens).toHaveLength(2);
  });
});

describe("what comes back", () => {
  it("is a phone that is gone only when Firebase says that its app is unregistered", async () => {
    for (const [answer, result] of [
      [no(404, "NOT_FOUND", "UNREGISTERED"), { as: "dead" }],
      // A project that is not there: every phone would go.
      [no(404, "NOT_FOUND"), { as: "failed", why: "404 NOT_FOUND" }],
      [
        no(403, "PERMISSION_DENIED", "SENDER_ID_MISMATCH"),
        { as: "failed", why: "403 SENDER_ID_MISMATCH" },
      ],
      // It is said of a message Firebase cannot read too.
      [
        no(400, "INVALID_ARGUMENT", "INVALID_ARGUMENT"),
        { as: "failed", why: "400 INVALID_ARGUMENT" },
      ],
      [[502, "<html>SECRET</html>"], { as: "failed", why: "502" }],
    ] as const)
      expect(
        await google([answer as Answer]).adapter.send(message(), WAIT_MS),
      ).toEqual(result);
  });

  it("is asked for twice at most when nothing came, and once when Google said no", async () => {
    const broke = google([new Error("ECONNRESET SECRET"), OK]);
    expect(await broke.adapter.send(message(), WAIT_MS)).toEqual({
      as: "sent",
    });
    const down = google([new Error("ECONNRESET SECRET")]);
    expect(await down.adapter.send(message(), WAIT_MS)).toEqual({
      as: "failed",
      why: "no connection",
    });
    expect(down.sent).toHaveLength(2);
    const no500 = google([no(500, "INTERNAL")]);
    await no500.adapter.send(message(), WAIT_MS);
    expect(no500.sent).toHaveLength(1);
  });

  it("is not waited for longer than it is given, signing in included", async () => {
    const { adapter, tokens, sent } = google([OK], ["never"]);
    expect(await adapter.send(message(), 20)).toEqual({
      as: "failed",
      why: "no connection",
    });
    expect(tokens).toHaveLength(2);
    expect(sent).toEqual([]);
  });
});

describe("the credentials", () => {
  const env = {
    FCM_PROJECT_ID: "crossy-test",
    FCM_CLIENT_EMAIL: CREDS.clientEmail,
    FCM_PRIVATE_KEY: PEM,
  };
  it("are three, and with any missing or empty there are none", () => {
    expect(readFcmCredentials(env)).toEqual(CREDS);
    for (const name of Object.keys(env))
      for (const value of [undefined, ""])
        expect(readFcmCredentials({ ...env, [name]: value })).toBeNull();
  });
  it("take the key as Google's file has it, with its line ends written out", () => {
    const flat = PEM.replaceAll("\n", "\\n");
    expect(readFcmCredentials({ ...env, FCM_PRIVATE_KEY: flat })).toEqual(
      CREDS,
    );
  });
});

describe("the adapter for an environment", () => {
  const env = {
    FCM_PROJECT_ID: CREDS.projectId,
    FCM_CLIENT_EMAIL: CREDS.clientEmail,
    FCM_PRIVATE_KEY: PEM,
  };

  it("is built from three good values, and says nothing", () => {
    const log = vi.fn();
    expect(fcmFrom(env, log)).toBeInstanceOf(FcmAdapter);
    expect(log).not.toHaveBeenCalled();
  });

  it("is null without them, and says what is missing", () => {
    const log = vi.fn();
    expect(fcmFrom({}, log)).toBeNull();
    expect(log.mock.calls.flat().join()).toContain("FCM_PROJECT_ID");
  });

  it("is null for a key that cannot be read, so the service still starts, and never repeats the key", () => {
    const log = vi.fn();
    const bad =
      "-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----";
    expect(fcmFrom({ ...env, FCM_PRIVATE_KEY: bad }, log)).toBeNull();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls.flat().join()).not.toContain("SECRET");
  });
});
