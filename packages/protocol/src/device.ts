// A phone that is sent an account's notifications (PROTOCOL.md section 12d, "Notifications"): the bodies
// of `POST /devices` and `POST /devices/forget`, and the facts about it the API and the session share.
// Pinned by vectors/crews/devices.json.
import { Unreadable, attempt, check, fields } from "./reading";

/** What Apple gave the app for this phone, as lowercase hex. It goes into the address of a request to
 * Apple, so nothing else is taken for one. */
const APPLE_TOKEN = /^[0-9a-f]{32,512}$/;

/** The Firebase installation ID an Android app is registered under. Google says to treat it as opaque, and
 * it only ever goes into a body. */
const ANDROID_TOKEN = /^[\x21-\x7e]{1,512}$/;

/** Which of Apple's hosts takes a token: a build signed for development has a sandbox one. */
export type ApnsHost = "sandbox" | "production";

export interface AppleDevice {
  readonly token: string;
  readonly environment: ApnsHost;
}

export interface AndroidDevice {
  readonly token: string;
  readonly platform: "android";
}

/** An iPhone's says nothing of what it is: it was the only kind once. */
export type Device = AppleDevice | AndroidDevice;

export const isAndroid = (device: Device): device is AndroidDevice =>
  "platform" in device;

/** The phones an account keeps, the newest registered, of either kind. */
export const DEVICES_MAX = 10;

const matching =
  (pattern: RegExp) =>
  (v: unknown): v is string =>
    typeof v === "string" && pattern.test(v);
const isAppleToken = matching(APPLE_TOKEN);
const isAndroidToken = matching(ANDROID_TOKEN);
const isHost = (v: unknown): v is ApnsHost =>
  v === "sandbox" || v === "production";

/** `POST /devices`, and each phone the API names to the session. */
export function readDevice(value: unknown): Device | null {
  return attempt(() => {
    const o = fields(value);
    if (o.platform === undefined)
      return {
        token: check(o.token, isAppleToken),
        environment: check(o.environment, isHost),
      };
    if (o.platform !== "android") throw new Unreadable();
    return { token: check(o.token, isAndroidToken), platform: "android" };
  });
}

/** The token of `POST /devices/forget`. The body does not say whose it is, and an Android phone's may be
 * anything an iPhone's may. */
export function readForgetDevice(value: unknown): string | null {
  return attempt(() => check(fields(value).token, isAndroidToken));
}
