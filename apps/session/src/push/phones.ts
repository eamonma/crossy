// One notification, sent to a person's phones (PROTOCOL.md sections 12d and 12h; DESIGN.md D39): to Apple, or to
// Google for an Android phone. Nothing here is looked up or kept, and nothing that was sent is logged: a code
// and a count.
import { isAndroid } from "@crossy/protocol";
import type { Device } from "@crossy/protocol";
import type { AlertResult, ApnsAdapter } from "./apns";
import type { DataMessage, FcmAdapter } from "./fcm";

/** How long Apple or Google has to answer one attempt. There are two at most, and the API waits ten
 * seconds. */
export const ATTEMPT_WAIT_MS = 4_000;

/** What carries a notification to each kind of phone. One whose key is not set is absent. */
export interface PhoneSenders {
  readonly apple?: Pick<ApnsAdapter, "alert"> | undefined;
  readonly google?: Pick<FcmAdapter, "send"> | undefined;
}

/** The answer to the API. A phone in neither count is in `dead`, or has no sender here. */
export interface PhonesPushed {
  readonly sent: number;
  readonly failed: number;
  /** Tokens Apple or Google says are gone, for the API to forget. */
  readonly dead: readonly string[];
}

/** One notification in each company's shape, as packages/protocol makes it. */
export interface PhoneNotification {
  /** What it is, for the log. */
  readonly what: string;
  readonly apple: { readonly collapseId: string; readonly payload: unknown };
  readonly google: { readonly data: DataMessage["data"] };
  readonly expiresAt: string;
}

export async function sendToPhones(
  senders: PhoneSenders,
  { what, apple, google, expiresAt }: PhoneNotification,
  devices: readonly Device[],
  now: () => number,
): Promise<PhonesPushed> {
  const body = JSON.stringify(apple.payload);
  const expiration = Math.floor(Date.parse(expiresAt) / 1000);
  const ttlS = expiration - Math.floor(now() / 1000);
  const send = (device: Device): Promise<AlertResult> | null => {
    if (isAndroid(device))
      return (
        senders.google?.send(
          { token: device.token, data: google.data, priority: "HIGH", ttlS },
          ATTEMPT_WAIT_MS,
        ) ?? null
      );
    const { collapseId } = apple;
    return (
      senders.apple?.alert(
        { ...device, body, collapseId, expiration },
        ATTEMPT_WAIT_MS,
      ) ?? null
    );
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
    dead: devices.flatMap(({ token }, i) =>
      results[i]?.as === "dead" ? [token] : [],
    ),
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** An id, before any of it goes into a header. */
export const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);
