// The Firebase adapter: what carries a message to an Android phone, over the FCM HTTP v1 API, beside
// apns.ts for iPhones. Node builtins only (fetch, and node:crypto for the RS256 signature); no Firebase
// library.
//
// A message is data and never a notification: the app draws what it shows (PROTOCOL.md sections 12a and
// 12d). It is addressed by the Firebase installation ID the app registered under; the older registration
// tokens are deprecated, and no Crossy app has ever had one.
//
// Signing in: a JWT signed by the service account is traded for an access token that lasts an hour. One is
// kept for every message, and got again shortly before it runs out or once Google refuses it.
//
// Nothing here keeps a list of phones or logs. What went wrong is a status and Google's own word for it.
import { createPrivateKey, createSign } from "node:crypto";
import type { KeyObject } from "node:crypto";
import type { AlertResult, Clock } from "./apns";

export interface FcmCredentials {
  readonly projectId: string;
  readonly clientEmail: string;
  /** The service account's RSA key, PEM text. */
  readonly privateKeyPem: string;
}

/** The three from the environment, or null when any is absent or empty: then nothing is sent. */
export function readFcmCredentials(
  env: NodeJS.ProcessEnv,
): FcmCredentials | null {
  const projectId = env["FCM_PROJECT_ID"] ?? "";
  const clientEmail = env["FCM_CLIENT_EMAIL"] ?? "";
  // The key in Google's file is a JSON string, and is often pasted with its line ends still written out.
  const privateKeyPem = (env["FCM_PRIVATE_KEY"] ?? "").replaceAll("\\n", "\n");
  if (projectId === "" || clientEmail === "" || privateKeyPem === "")
    return null;
  return { projectId, clientEmail, privateKeyPem };
}

/**
 * The adapter for this environment, or null with a line saying why nothing is sent to Android phones. A key
 * that cannot be read is one of those: rooms must open whatever was pasted here.
 */
export function fcmFrom(
  env: NodeJS.ProcessEnv,
  log: (line: string) => void,
): FcmAdapter | null {
  const creds = readFcmCredentials(env);
  if (creds === null) {
    log(
      "FCM env incomplete (FCM_PROJECT_ID / FCM_CLIENT_EMAIL / FCM_PRIVATE_KEY): " +
        "nothing is sent to Android phones",
    );
    return null;
  }
  try {
    return new FcmAdapter(creds);
  } catch {
    // Never the error itself, which could quote the key.
    log("FCM_PRIVATE_KEY is not a key: nothing is sent to Android phones");
    return null;
  }
}

/** One message to one phone. */
export interface DataMessage {
  /** The Firebase installation ID. */
  readonly token: string;
  readonly data: Readonly<Record<string, string>>;
  /** HIGH wakes a sleeping phone, and is for what its person will see. */
  readonly priority: "HIGH" | "NORMAL";
  /** Seconds after which Google stops trying; 0 is now or never. */
  readonly ttlS: number;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";
/** The longest Google allows. */
const ASSERTION_S = 3600;
/** Sign in again this long before the access token runs out. */
export const SIGN_IN_AGAIN_MS = 5 * 60_000;
/** Four weeks, the longest Firebase keeps a message. */
const TTL_MAX_S = 2_419_200;

interface Access {
  readonly token: string;
  readonly until: number;
}

/** Google answered, and the answer was no. */
class Refused extends Error {
  constructor(readonly why: string) {
    super(why);
  }
}

export class FcmAdapter {
  private readonly key: KeyObject;
  private readonly url: string;
  /** Shared by whoever asks while it is under way. */
  private access: Promise<Access> | null = null;

  constructor(
    private readonly creds: FcmCredentials,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: Clock = () => Date.now(),
  ) {
    // A bad key fails here, at the start (fcmFrom), and not at the first message.
    this.key = createPrivateKey(creds.privateKeyPem);
    this.url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/messages:send`;
  }

  /**
   * Deliver one message, waiting `waitMs` for each of two attempts at most, signing in included. The second
   * is made only when nothing came back; the first may have landed all the same, and the app shows one.
   * Never throws.
   */
  async send(message: DataMessage, waitMs: number): Promise<AlertResult> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const signal = AbortSignal.timeout(waitMs);
      try {
        return await this.post(message, signal);
      } catch (error) {
        if (error instanceof Refused) return { as: "failed", why: error.why };
      }
    }
    return { as: "failed", why: "no connection" };
  }

  private async post(
    { token, data, priority, ttlS }: DataMessage,
    signal: AbortSignal,
  ): Promise<AlertResult> {
    const access = await this.signedIn(signal);
    const ttl = Math.min(Math.max(0, Math.floor(ttlS)), TTL_MAX_S);
    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${access.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        message: {
          fid: token,
          data,
          android: {
            priority,
            ttl: `${ttl}s`,
          },
        },
      }),
      signal,
    });
    const body = await res.text();
    if (res.ok) return { as: "sent" };
    if (res.status === 401) this.access = null;
    const { code, detail } = readError(body);
    if (detail === "UNREGISTERED") return { as: "dead" };
    return { as: "failed", why: say(res.status, detail ?? code) };
  }

  private async signedIn(signal: AbortSignal): Promise<Access> {
    const held = this.access;
    if (held !== null) {
      const access = await held;
      if (this.now() < access.until) return access;
    }
    // Whoever is first to find it old gets the next one, and the rest wait for that.
    if (this.access === held) {
      const next = this.signIn(signal);
      this.access = next;
      next.catch(() => {
        if (this.access === next) this.access = null;
      });
    }
    return this.access ?? this.signedIn(signal);
  }

  private async signIn(signal: AbortSignal): Promise<Access> {
    const at = this.now();
    const res = await this.fetchImpl(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: GRANT,
        assertion: this.assertion(Math.floor(at / 1000)),
      }),
      signal,
    });
    const body = parse(await res.text());
    const { access_token: token, expires_in: seconds, error } = body;
    if (!res.ok || typeof token !== "string" || typeof seconds !== "number")
      throw new Refused(`sign-in ${say(res.status, error)}`);
    return { token, until: at + seconds * 1000 - SIGN_IN_AGAIN_MS };
  }

  private assertion(iat: number): string {
    const part = (value: object): string =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const claims = {
      iss: this.creds.clientEmail,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + ASSERTION_S,
    };
    const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(this.key);
    return `${unsigned}.${signature.toString("base64url")}`;
  }
}

function parse(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null)
      return value as Record<string, unknown>;
  } catch {
    // Something in between answered, not Google.
  }
  return {};
}

/** Google's word for an error, and Firebase's own where there is one, which says more. */
function readError(text: string): { code: unknown; detail: unknown } {
  const error = (parse(text)["error"] ?? {}) as Record<string, unknown>;
  const details = Array.isArray(error["details"]) ? error["details"] : [];
  const detail = (details as ({ errorCode?: unknown } | null)[]).find(
    (one) => typeof one?.errorCode === "string",
  )?.errorCode;
  return { code: error["status"], detail };
}

/** Google's words are single ones. Anything else came from something in between, and is not repeated. */
function say(status: number, word: unknown): string {
  const known = typeof word === "string" && /^[A-Za-z_]{1,40}$/.test(word);
  return known ? `${status} ${word}` : `${status}`;
}
