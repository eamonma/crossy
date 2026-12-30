// The Web Push adapter: what carries a message to a browser, through whichever of the four makers gave it
// its address, beside apns.ts for iPhones and fcm.ts for Android phones. Node builtins only (fetch and
// node:crypto); no web push library.
//
// The message is sealed for that browser alone (RFC 8291 over RFC 8188), so its maker carries what it cannot
// read. The request is signed with our own key pair (RFC 8292): a browser is tied to the public half when
// its person allows notifications, and no other key can send to it.
//
// The address is a URL that a client gave. `readDevice` has read it before anything here sees it, which takes
// only the makers' hosts, and no redirect is followed.
//
// Nothing here keeps a list of browsers or logs. What went wrong is a status: a maker's own words for it can
// hold the address.
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import type { KeyObject } from "node:crypto";
import type { WebDevice, WebNotificationSent } from "@crossy/protocol";
import type { AlertResult, Clock } from "./apns";

const CURVE = "prime256v1";
/** The one record a message is, and the most that every maker takes (RFC 8030, section 7.2). */
const RECORD_BYTES = 4096;
/** Salt, record size, and the length of the key that follows. */
const HEAD_BYTES = 21;
const POINT_BYTES = 65;
const TAG_BYTES = 16;
/** What is left of a record for the text, with one byte that ends it. */
const TEXT_BYTES = RECORD_BYTES - HEAD_BYTES - POINT_BYTES - TAG_BYTES - 1;
/** How long a signature is good for. RFC 8292 allows a day. */
const SIGNED_S = 12 * 60 * 60;
/** Where a press leads, unless WEB_ORIGIN says otherwise. */
const SITE = "https://crossy.party";

const bytes = (text: string): Buffer => Buffer.from(text, "base64url");
const derive = (
  key: Buffer,
  salt: Buffer,
  info: string | Buffer,
  length: number,
): Buffer => Buffer.from(hkdfSync("sha256", key, salt, info, length));

/**
 * A text only this browser can read. `once` is the key and the salt of this one message, which are new every
 * time; only RFC 8291's own example gives them.
 */
export function seal(
  text: string,
  { p256dh, auth }: WebDevice["keys"],
  once?: { readonly privateKey: Buffer; readonly salt: Buffer },
): Buffer {
  const ours = createECDH(CURVE);
  if (once === undefined) ours.generateKeys();
  else ours.setPrivateKey(once.privateKey);
  const salt = once?.salt ?? randomBytes(16);
  const point = ours.getPublicKey();
  const theirs = bytes(p256dh);
  const secret = derive(
    ours.computeSecret(theirs),
    bytes(auth),
    Buffer.concat([Buffer.from("WebPush: info\0"), theirs, point]),
    32,
  );
  const key = derive(secret, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = derive(secret, salt, "Content-Encoding: nonce\0", 12);
  const head = Buffer.alloc(HEAD_BYTES);
  salt.copy(head);
  head.writeUInt32BE(RECORD_BYTES, 16);
  head[20] = point.length;
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  return Buffer.concat([
    head,
    point,
    cipher.update(text, "utf8"),
    // The end of the last record.
    cipher.update(Buffer.from([2])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

export interface WebPushKeys {
  readonly privateKey: KeyObject;
  /** The public half as a browser is given it. */
  readonly publicKey: string;
  /** How a maker can reach whoever sends: `mailto:` or `https:`. */
  readonly contact: string;
}

/** One message to one browser. */
export interface WebRequest extends Pick<
  WebNotificationSent,
  "topic" | "urgency"
> {
  readonly device: WebDevice;
  /** The text that is sealed. */
  readonly body: string;
  /** Seconds after which the maker stops trying; 0 is now or never. */
  readonly ttlS: number;
}

/**
 * The adapter for this environment, or null with a line saying why nothing is sent to browsers. A pair that
 * is not one is among the reasons, since no browser would take what it signs. Rooms must open whatever was
 * pasted here, so it is no reason to stop.
 */
export function webPushFrom(
  env: NodeJS.ProcessEnv,
  log: (line: string) => void,
  fetchImpl: typeof fetch = fetch,
  now: Clock = () => Date.now(),
): WebPushAdapter | null {
  const refuse = (why: string): null => {
    log(`${why}: nothing is sent to browsers`);
    return null;
  };
  const publicKey = env["WEB_PUSH_PUBLIC_KEY"] ?? "";
  const privateHalf = env["WEB_PUSH_PRIVATE_KEY"] ?? "";
  const contact = env["WEB_PUSH_CONTACT"] ?? "";
  if (publicKey === "" || privateHalf === "" || contact === "")
    return refuse(
      "Web push env incomplete (WEB_PUSH_PUBLIC_KEY / WEB_PUSH_PRIVATE_KEY / WEB_PUSH_CONTACT)",
    );
  // None of these repeats what was pasted.
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s/]+\S*)$/.test(contact))
    return refuse("WEB_PUSH_CONTACT is not a mailto: or an https: address");
  const site = originOf(env["WEB_ORIGIN"] || SITE);
  if (site === null) return refuse("WEB_ORIGIN is not a website's address");
  const privateKey = keyOf(privateHalf, publicKey);
  if (privateKey === null)
    return refuse(
      "WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY are not one key pair",
    );
  return new WebPushAdapter(
    { privateKey, publicKey, contact },
    site,
    fetchImpl,
    now,
  );
}

function originOf(address: string): string | null {
  const url = URL.canParse(address) ? new URL(address) : null;
  const web = url?.protocol === "https:" || url?.protocol === "http:";
  return web ? url.origin : null;
}

/** The private half ready to sign with, or null when the public one is not its other half. */
function keyOf(privateHalf: string, publicKey: string): KeyObject | null {
  try {
    const ecdh = createECDH(CURVE);
    ecdh.setPrivateKey(bytes(privateHalf));
    const point = ecdh.getPublicKey();
    if (point.toString("base64url") !== publicKey) return null;
    return createPrivateKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        d: privateHalf,
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
  } catch {
    return null;
  }
}

export class WebPushAdapter {
  constructor(
    private readonly keys: WebPushKeys,
    /** The website's own address, which a press leads to. */
    readonly site: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: Clock = () => Date.now(),
  ) {}

  /**
   * Deliver one message, waiting `waitMs` for each of two attempts at most. The second is made only when
   * nothing came back; the first may have landed all the same, and the topic makes the two one. Never
   * throws.
   */
  async send(request: WebRequest, waitMs: number): Promise<AlertResult> {
    if (Buffer.byteLength(request.body) > TEXT_BYTES)
      return { as: "failed", why: "too long" };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.post(request, AbortSignal.timeout(waitMs));
      } catch {
        // Never the error itself, which could name the address.
      }
    }
    return { as: "failed", why: "no connection" };
  }

  private async post(
    { device, body, topic, urgency, ttlS }: WebRequest,
    signal: AbortSignal,
  ): Promise<AlertResult> {
    const res = await this.fetchImpl(device.token, {
      method: "POST",
      redirect: "manual",
      headers: {
        authorization: `vapid t=${this.token(device.token)}, k=${this.keys.publicKey}`,
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(Math.max(0, Math.floor(ttlS))),
        urgency,
        topic,
      },
      body: new Uint8Array(seal(body, device.keys)),
      signal,
    });
    // Not read: it can be anything, of any length.
    await res.body?.cancel().catch(() => undefined);
    if ([200, 201, 202].includes(res.status)) return { as: "sent" };
    if (res.status === 404 || res.status === 410) return { as: "dead" };
    // 403 among them, which is our key's fault and says nothing of the browser.
    return { as: "failed", why: `${res.status}` };
  }

  /** Who sends this, for one maker's host (RFC 8292). */
  private token(address: string): string {
    const part = (value: object): string =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
      aud: new URL(address).origin,
      exp: Math.floor(this.now() / 1000) + SIGNED_S,
      sub: this.keys.contact,
    })}`;
    const signature = sign("sha256", Buffer.from(unsigned), {
      key: this.keys.privateKey,
      dsaEncoding: "ieee-p1363",
    });
    return `${unsigned}.${signature.toString("base64url")}`;
  }
}
