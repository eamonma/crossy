// The Web Push sender (PROTOCOL.md section 12d, "In a browser"): the sealing against RFC 8291's own example,
// the signing by RFC 8292, the request, and what is made of each answer. A fake fetch stands in for the
// browsers' makers, so nothing leaves the process.
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  verify,
} from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { WebDevice } from "@crossy/protocol";
import { WebPushAdapter, seal, webPushFrom } from "./webpush";
import type { WebRequest } from "./webpush";

// RFC 8291, section 5 and appendix A.
const RFC = {
  text: "When I grow up, I want to be a watermelon",
  keys: {
    p256dh:
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  },
  /** The browser's own half. */
  browser: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  /** The sender's, for this one message. */
  sender: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const bytes = (text: string) => Buffer.from(text, "base64url");

/** What the browser does with a body it is sent. */
function open(body: Buffer): string {
  const [salt, size, length] = [
    body.subarray(0, 16),
    body.readUInt32BE(16),
    body[20]!,
  ];
  expect(size).toBe(4096);
  const sender = body.subarray(21, 21 + length);
  const mine = createECDH("prime256v1");
  mine.setPrivateKey(bytes(RFC.browser));
  const derive = (key: Buffer, salted: Buffer, info: Buffer, n: number) =>
    Buffer.from(hkdfSync("sha256", key, salted, info, n));
  const secret = derive(
    mine.computeSecret(sender),
    bytes(RFC.keys.auth),
    Buffer.concat([
      Buffer.from("WebPush: info\0"),
      mine.getPublicKey(),
      sender,
    ]),
    32,
  );
  const key = derive(
    secret,
    salt,
    Buffer.from("Content-Encoding: aes128gcm\0"),
    16,
  );
  const nonce = derive(
    secret,
    salt,
    Buffer.from("Content-Encoding: nonce\0"),
    12,
  );
  const rest = body.subarray(21 + length);
  const cipher = createDecipheriv("aes-128-gcm", key, nonce);
  cipher.setAuthTag(rest.subarray(-16));
  const text = Buffer.concat([
    cipher.update(rest.subarray(0, -16)),
    cipher.final(),
  ]);
  // The last record of a message ends in a 2.
  expect(text.at(-1)).toBe(2);
  return text.subarray(0, -1).toString("utf8");
}

const pair = createECDH("prime256v1");
pair.generateKeys();
const ENV = {
  WEB_PUSH_PUBLIC_KEY: pair.getPublicKey("base64url"),
  WEB_PUSH_PRIVATE_KEY: Buffer.from(
    pair.getPrivateKey("hex").padStart(64, "0"),
    "hex",
  ).toString("base64url"),
  WEB_PUSH_CONTACT: "mailto:push@example.com",
};
const NOW = Date.parse("2026-12-23T21:00:00.000Z");
const browser: WebDevice = {
  platform: "web",
  token: "https://updates.push.services.mozilla.com/wpush/v2/SECRETADDRESS",
  keys: RFC.keys,
};
const REQUEST: WebRequest = {
  device: browser,
  body: '{"web_push":8030}',
  topic: "a1000000000040008000000000000001",
  urgency: "high",
  ttlS: 10_800,
};
const WAIT_MS = 4_000;

type Answer = number | Error | "never";
/** A maker, answering each request in turn; the last answer stands for the rest. */
function maker(...answers: Answer[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetchImpl = ((url: string, init: RequestInit) => {
    const answer = answers[Math.min(requests.length, answers.length - 1)]!;
    requests.push({ url, init });
    if (answer === "never")
      return new Promise((_, reject) => {
        init.signal!.addEventListener("abort", () =>
          reject(init.signal!.reason as Error),
        );
      });
    if (answer instanceof Error) return Promise.reject(answer);
    const headers =
      answer === 307 ? { location: "http://169.254.169.254/" } : {};
    return Promise.resolve(new Response(null, { status: answer, headers }));
  }) as unknown as typeof fetch;
  const adapter = webPushFrom(
    ENV,
    () => undefined,
    fetchImpl,
    () => NOW,
  )!;
  return { adapter, requests };
}

describe("the sealing", () => {
  it("is RFC 8291's worked example, byte for byte", () => {
    const sealed = seal(RFC.text, RFC.keys, {
      privateKey: bytes(RFC.sender),
      salt: bytes(RFC.salt),
    });
    expect(sealed.toString("base64url")).toBe(RFC.body);
    expect(open(sealed)).toBe(RFC.text);
  });

  it("is with a new key and a new salt every time, and the browser reads each", () => {
    const [one, two] = [seal("Sharp turn 🔥", RFC.keys), seal("x", RFC.keys)];
    expect(open(one)).toBe("Sharp turn 🔥");
    expect(open(two)).toBe("x");
    expect(one.subarray(0, 16)).not.toEqual(two.subarray(0, 16));
    expect(one.subarray(21, 86)).not.toEqual(two.subarray(21, 86));
  });
});

describe("the request", () => {
  it("goes to the browser's address, sealed, with what the maker has to know", async () => {
    const { adapter, requests } = maker(201);
    expect(await adapter.send(REQUEST, WAIT_MS)).toEqual({ as: "sent" });
    const { url, init } = requests[0]!;
    expect(url).toBe(browser.token);
    expect(init.method).toBe("POST");
    const { authorization, ...headers } = init.headers as Record<
      string,
      string
    >;
    expect(headers).toEqual({
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "10800",
      urgency: "high",
      topic: REQUEST.topic,
    });
    expect(open(Buffer.from(init.body as Uint8Array))).toBe(REQUEST.body);

    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(authorization!)!;
    expect(key).toBe(ENV.WEB_PUSH_PUBLIC_KEY);
    const [head, claims, signature] = token!.split(".");
    const said = (part: string): unknown => JSON.parse(bytes(part).toString());
    expect(said(head!)).toEqual({ typ: "JWT", alg: "ES256" });
    expect(said(claims!)).toEqual({
      aud: "https://updates.push.services.mozilla.com",
      // RFC 8292: no more than a day.
      exp: NOW / 1000 + 12 * 60 * 60,
      sub: ENV.WEB_PUSH_CONTACT,
    });
    const point = pair.getPublicKey();
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${head}.${claims}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        bytes(signature!),
      ),
    ).toBe(true);
  });

  it("asks for now or never once it is worth nothing", async () => {
    const { adapter, requests } = maker(201);
    await adapter.send({ ...REQUEST, ttlS: -5 }, WAIT_MS);
    expect((requests[0]!.init.headers as { ttl: string }).ttl).toBe("0");
  });

  it("follows no redirect: the address is a client's and so would the next one be", async () => {
    const { adapter, requests } = maker(307);
    expect(await adapter.send(REQUEST, WAIT_MS)).toEqual({
      as: "failed",
      why: "307",
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.init.redirect).toBe("manual");
  });

  it("sends nothing over 4,096 bytes, which a maker need not take", async () => {
    const { adapter, requests } = maker(201);
    const send = (length: number) =>
      adapter.send({ ...REQUEST, body: "a".repeat(length) }, WAIT_MS);
    expect(await send(3993)).toEqual({ as: "sent" });
    expect(requests[0]!.init.body).toHaveLength(4096);
    expect(await send(3994)).toEqual({ as: "failed", why: "too long" });
    expect(requests).toHaveLength(1);
  });
});

describe("what comes back", () => {
  it("is sent, gone or failed, and our own key's fault is never a browser that is gone", async () => {
    const as = async (status: number) =>
      (await maker(status).adapter.send(REQUEST, WAIT_MS)).as;
    for (const status of [200, 201, 202])
      expect(await as(status), `${status}`).toBe("sent");
    for (const status of [404, 410])
      expect(await as(status), `${status}`).toBe("dead");
    for (const status of [204, 301, 400, 401, 403, 413, 429, 500, 503])
      expect(await as(status), `${status}`).toBe("failed");
  });

  it("is asked for once more when nothing came back, and then let go", async () => {
    const once = maker(new Error("ECONNRESET SECRETADDRESS"), 201);
    expect(await once.adapter.send(REQUEST, WAIT_MS)).toEqual({ as: "sent" });
    const never = maker(new Error("ECONNRESET SECRETADDRESS"));
    expect(await never.adapter.send(REQUEST, WAIT_MS)).toEqual({
      as: "failed",
      why: "no connection",
    });
    expect(never.requests).toHaveLength(2);
  });

  it("is not waited for for ever", async () => {
    const { adapter, requests } = maker("never");
    expect(await adapter.send(REQUEST, 5)).toEqual({
      as: "failed",
      why: "no connection",
    });
    expect(requests).toHaveLength(2);
  });
});

describe("the key pair", () => {
  const from = (env: NodeJS.ProcessEnv) => {
    const log = vi.fn<(line: string) => void>();
    return { adapter: webPushFrom(env, log), log };
  };

  it("sends from the website it is told of, and from Crossy's own when it is not", () => {
    expect(from(ENV).adapter).toBeInstanceOf(WebPushAdapter);
    expect(from(ENV).adapter!.site).toBe("https://crossy.party");
    const there = { ...ENV, WEB_ORIGIN: "https://staging.example/" };
    expect(from(there).adapter!.site).toBe("https://staging.example");
    expect(from(ENV).log).not.toHaveBeenCalled();
  });

  it("is absent with any of the three absent, and one line says so", () => {
    for (const name of Object.keys(ENV))
      for (const value of [undefined, ""]) {
        const { adapter, log } = from({ ...ENV, [name]: value });
        expect(adapter).toBeNull();
        expect(log).toHaveBeenCalledTimes(1);
        expect(log.mock.calls[0]![0]).toMatch(/nothing is sent to browsers/);
      }
  });

  it("is refused when its halves are not of one pair, or are no keys, and no half is repeated", () => {
    const other = createECDH("prime256v1");
    other.generateKeys();
    for (const wrong of [
      { WEB_PUSH_PUBLIC_KEY: other.getPublicKey("base64url") },
      { WEB_PUSH_PUBLIC_KEY: "SECRET" },
      { WEB_PUSH_PRIVATE_KEY: "SECRET" },
      { WEB_PUSH_PRIVATE_KEY: Buffer.alloc(32).toString("base64url") },
      { WEB_PUSH_CONTACT: "SECRET" },
      { WEB_ORIGIN: "SECRET" },
    ]) {
      const { adapter, log } = from({ ...ENV, ...wrong });
      expect(adapter, Object.keys(wrong)[0]).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      const line = log.mock.calls[0]![0];
      expect(line).toMatch(/nothing is sent to browsers/);
      for (const value of [
        "SECRET",
        ENV.WEB_PUSH_PRIVATE_KEY,
        ENV.WEB_PUSH_PUBLIC_KEY,
      ])
        expect(line).not.toContain(value);
    }
  });
});
