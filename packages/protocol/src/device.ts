// A phone that is sent an account's notifications (PROTOCOL.md section 12d, "Notifications"): the bodies
// of `POST /devices` and `POST /devices/forget`, and the two facts about it the API and the session share.
import { attempt, check, fields } from "./reading";

/** What Apple gave the app for this phone, as lowercase hex. It goes into the address of a request to
 * Apple, so nothing else is taken for one. */
const DEVICE_TOKEN = /^[0-9a-f]{32,512}$/;

/** Which of Apple's hosts takes a token: a build signed for development has a sandbox one. */
export type ApnsHost = "sandbox" | "production";

export interface Device {
  readonly token: string;
  readonly environment: ApnsHost;
}

/** The phones an account keeps, the newest registered. */
export const DEVICES_MAX = 10;

const isToken = (v: unknown): v is string =>
  typeof v === "string" && DEVICE_TOKEN.test(v);
const isHost = (v: unknown): v is ApnsHost =>
  v === "sandbox" || v === "production";

/** `POST /devices`, and each phone the API names to the session. */
export function readDevice(value: unknown): Device | null {
  return attempt(() => {
    const o = fields(value);
    return {
      token: check(o.token, isToken),
      environment: check(o.environment, isHost),
    };
  });
}

/** The token of `POST /devices/forget`. */
export function readForgetDevice(value: unknown): string | null {
  return attempt(() => check(fields(value).token, isToken));
}
