// One notification, sent to a person's phones and browsers (PROTOCOL.md sections 12d and 12h; DESIGN.md D39): to
// Apple, to Google for an Android phone, or to whoever made the browser. Nothing here is looked up or kept, and
// nothing that was sent is logged: a code and a count.
import { BROWSERS_MAX, DEVICES_MAX, readDevice } from "@crossy/protocol";
import type { Device, WebNotificationSent } from "@crossy/protocol";
import type { AlertResult, ApnsAdapter } from "./apns";
import type { DataMessage, FcmAdapter } from "./fcm";
import type { WebPushAdapter } from "./webpush";

/** How long Apple, Google or a browser's maker has to answer one attempt. There are two at most, and the API waits ten
 * seconds. */
export const ATTEMPT_WAIT_MS = 4_000;

/** What carries a notification to each kind of device. One whose key is not set is absent. */
export interface PhoneSenders {
  readonly apple?: Pick<ApnsAdapter, "alert"> | undefined;
  readonly google?: Pick<FcmAdapter, "send"> | undefined;
  readonly web?: Pick<WebPushAdapter, "send" | "site"> | undefined;
}

/** The answer to the API. A device in neither count is in `dead`, or has no sender here. */
export interface PhonesPushed {
  readonly sent: number;
  readonly failed: number;
  /** Tokens and addresses that are said to be gone, for the API to forget. */
  readonly dead: readonly string[];
}

/** A device as the API named it. Null for one this session does not know: an API may be newer than it. */
export type Named = Device | null;

/**
 * The devices of a request, or null for no list, or for more than an account has. One that cannot be read
 * costs the others nothing.
 */
export function readDevices(raw: unknown): readonly Named[] | null {
  if (!Array.isArray(raw)) return null;
  const named = raw.map(readDevice);
  const known = named.filter((one) => one !== null).length;
  return known > DEVICES_MAX + BROWSERS_MAX ? null : named;
}

/** One notification in each company's shape, as packages/protocol makes it. */
export interface PhoneNotification {
  /** What it is, for the log. */
  readonly what: string;
  readonly apple: { readonly collapseId: string; readonly payload: unknown };
  readonly google: { readonly data: DataMessage["data"] };
  /** For a browser, whose press leads to this website. */
  readonly web: (site: string) => WebNotificationSent;
  readonly expiresAt: string;
}

export async function sendToPhones(
  senders: PhoneSenders,
  { what, apple, google, web, expiresAt }: PhoneNotification,
  devices: readonly Named[],
  now: () => number,
): Promise<PhonesPushed> {
  const body = JSON.stringify(apple.payload);
  const expiration = Math.floor(Date.parse(expiresAt) / 1000);
  const ttlS = expiration - Math.floor(now() / 1000);
  const send = (
    device: Named,
  ): Promise<AlertResult> | AlertResult | undefined => {
    if (device === null) return { as: "failed", why: "unknown device" };
    // Every kind by its name. One that is added and has no case here does not compile.
    switch (device.platform) {
      case "web": {
        if (senders.web === undefined) return undefined;
        const { message, topic, urgency } = web(senders.web.site);
        return senders.web.send(
          { device, body: JSON.stringify(message), topic, urgency, ttlS },
          ATTEMPT_WAIT_MS,
        );
      }
      case "android":
        return senders.google?.send(
          { token: device.token, data: google.data, priority: "HIGH", ttlS },
          ATTEMPT_WAIT_MS,
        );
      case undefined:
        return senders.apple?.alert(
          {
            token: device.token,
            environment: device.environment,
            body,
            collapseId: apple.collapseId,
            expiration,
          },
          ATTEMPT_WAIT_MS,
        );
      default:
        return device satisfies never;
    }
  };
  const results = await Promise.all(devices.map(send));
  const failures = new Map<string, number>();
  for (const result of results)
    if (result?.as === "failed")
      failures.set(result.why, (failures.get(result.why) ?? 0) + 1);
  if (failures.size > 0)
    console.error(
      `${what} push failed: ${[...failures].map(([why, n]) => `${why}: ${n}`).join(", ")}`,
    );
  return {
    sent: results.filter((one) => one?.as === "sent").length,
    failed: results.filter((one) => one?.as === "failed").length,
    dead: devices.flatMap((device, i) =>
      device !== null && results[i]?.as === "dead" ? [device.token] : [],
    ),
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** An id, before any of it goes into a header. */
export const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);
