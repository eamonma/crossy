// A push decision as the message an Android phone is sent (PROTOCOL.md section 12a, "On an Android phone"),
// pinned by vectors/live-activity/android-sent.json. The policy decides what and when for both kinds of
// phone; this only says it in Firebase's shape. INV-6: the state is counts and who is there, and there is no
// field here for a letter, a square, a name or the room's own name.
import { LIVE_ACTIVITY_MAX_AGE_MS } from "@crossy/protocol";
import { EXPIRATION_S } from "./apns";
import type { DataMessage } from "./fcm";
import type { PushDecision } from "./policy";

/** [state] is the content-state as JSON text, the bytes an iPhone is sent under `aps.content-state`. */
export function liveUpdate(
  decision: PushDecision,
  gameId: string,
  state: string,
  nowMs: number,
): Omit<DataMessage, "token"> {
  const { event, priority, alert, dismissMs, expirationS } = decision;
  const iso = (ms: number): string => new Date(ms).toISOString();
  return {
    priority: priority === 10 ? "HIGH" : "NORMAL",
    // An end is true however late it lands, and until it does the notification stays.
    ttlS:
      event === "end"
        ? LIVE_ACTIVITY_MAX_AGE_MS / 1000
        : (expirationS ?? EXPIRATION_S),
    data: {
      about: "room",
      gameId,
      event: alert === undefined ? event : "finish",
      at: iso(nowMs),
      state,
      ...(dismissMs === undefined ? {} : { until: iso(nowMs + dismissMs) }),
    },
  };
}
