// A browser that is sent notifications (PROTOCOL.md section 12d, "In a browser"): which addresses are one of
// the four makers', which keys can be sealed for, and the shape of what is sent. Pinned by
// vectors/crews/devices.json and vectors/web-push.

/** The most characters of a browser's address. */
export const WEB_ADDRESS_MAX = 2048;

/**
 * An address at Google, Mozilla, Apple or Microsoft. A client gives it and our server calls it, so it is
 * matched as it is written, and not taken apart by a parser that would first mend it: no port, no user, no
 * fragment, no backslash, and a host in small letters that a slash follows at once.
 */
const WEB_ADDRESS =
  /^https:\/\/(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)+(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))\/[\x21\x22\x24-\x5b\x5d-\x7e]*$/;

export const isWebAddress = (v: unknown): v is string =>
  typeof v === "string" && v.length <= WEB_ADDRESS_MAX && WEB_ADDRESS.test(v);

const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** `length` bytes written in base64url in the one way there is, or null. */
function bytesOf(text: string, length: number): number[] | null {
  if (text.length !== Math.ceil((length * 8) / 6)) return null;
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  for (const character of text) {
    const six = BASE64URL.indexOf(character);
    if (six === -1) return null;
    held = (held << 6) | six;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    bytes.push(held >> bits);
    held &= (1 << bits) - 1;
  }
  return held === 0 ? bytes : null;
}

// P-256 (FIPS 186-4): y^2 = x^3 - 3x + b, modulo p.
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const numberOf = (bytes: readonly number[]): bigint =>
  bytes.reduce((sum, byte) => sum * 256n + BigInt(byte), 0n);

/** `p256dh`: a point of P-256 written whole. One off the curve could give away what it is mixed with. */
export function isBrowserKey(v: unknown): v is string {
  const bytes = typeof v === "string" ? bytesOf(v, 65) : null;
  if (bytes === null || bytes[0] !== 4) return false;
  const x = numberOf(bytes.slice(1, 33));
  const y = numberOf(bytes.slice(33));
  return x < P && y < P && (y * y - (x * x * x - 3n * x + B)) % P === 0n;
}

/** `auth`: 16 bytes. */
export const isBrowserSecret = (v: unknown): v is string =>
  typeof v === "string" && bytesOf(v, 16) !== null;

/** A notification for a browser: what is sealed, and what the request says of it. */
export interface WebNotificationSent {
  /** The id with no hyphens, 32 characters, which is the most RFC 8030 allows. */
  readonly topic: string;
  readonly urgency: "high" | "normal";
  readonly expiresAt: string;
  readonly message: WebMessage;
}

/** The declarative form, which Safari can show by itself and a page's worker reads everywhere. */
export interface WebMessage {
  readonly web_push: 8030;
  readonly notification: {
    readonly title: string;
    readonly body?: string;
    /** Where a press leads when no worker has handled it. */
    readonly navigate: string;
    readonly tag: string;
    readonly silent: boolean;
    readonly data: Readonly<Record<string, unknown>>;
  };
}

/** In code points. At six bytes each at the most, both lines and the rest are under 4,096 bytes. */
const TITLE_MAX = 300;
const BODY_MAX = 200;

function cut(text: string, most: number): string {
  const characters = [...text];
  return characters.length <= most
    ? text
    : `${characters.slice(0, most - 1).join("")}…`;
}

export function webNotification(
  /** The website's own address. */
  site: string,
  of: {
    /** One notification for each of these. */
    readonly id: string;
    readonly title: string;
    readonly body: string | null;
    readonly sounds: boolean;
    readonly expiresAt: string;
    readonly data: Readonly<Record<string, unknown>>;
  },
): WebNotificationSent {
  const topic = of.id.replaceAll("-", "");
  return {
    topic,
    urgency: of.sounds ? "high" : "normal",
    expiresAt: of.expiresAt,
    message: {
      web_push: 8030,
      notification: {
        title: cut(of.title, TITLE_MAX),
        ...(of.body === null ? {} : { body: cut(of.body, BODY_MAX) }),
        // Home, which has every invitation and every ask on it. A room does not open for somebody who has
        // not come in, and only the page can do that.
        navigate: `${site}/`,
        tag: topic,
        silent: !of.sounds,
        data: of.data,
      },
    },
  };
}
