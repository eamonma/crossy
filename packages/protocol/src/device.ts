// A phone or a browser that is sent an account's notifications (PROTOCOL.md section 12d, "Notifications"): the
// bodies of `POST /devices` and `POST /devices/forget`, and the facts about it the API and the session share.
// Pinned by vectors/crews/devices.json.
import { Unreadable, attempt, check, fields } from "./reading";
import { isBrowserKey, isBrowserSecret, isWebAddress } from "./web-push";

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
  /** Never there: an iPhone's body says nothing of what it is, since it was the only kind once. */
  readonly platform?: undefined;
  readonly environment: ApnsHost;
}

export interface AndroidDevice {
  readonly token: string;
  readonly platform: "android";
}

/** A browser, by what it gives a page that its person has allowed (a `PushSubscription`). */
export interface WebDevice {
  /** The address at its maker, which the session calls. */
  readonly token: string;
  readonly platform: "web";
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

export type Phone = AppleDevice | AndroidDevice;

/** Told apart by the value of `platform`. That it is there says nothing: a browser has one too. */
export type Device = Phone | WebDevice;

export const isAndroid = (device: Device): device is AndroidDevice =>
  device.platform === "android";
export const isWeb = (device: Device): device is WebDevice =>
  device.platform === "web";
export const isPhone = (device: Device): device is Phone => !isWeb(device);

/** The phones an account keeps, the newest registered, of either kind. */
export const DEVICES_MAX = 10;
/** The browsers an account keeps, counted by themselves so that they never push out a phone. */
export const BROWSERS_MAX = 10;

const matching =
  (pattern: RegExp) =>
  (v: unknown): v is string =>
    typeof v === "string" && pattern.test(v);
const isAppleToken = matching(APPLE_TOKEN);
const isAndroidToken = matching(ANDROID_TOKEN);
const isHost = (v: unknown): v is ApnsHost =>
  v === "sandbox" || v === "production";

/** `POST /devices`, and each device the API names to the session. Null for a kind it does not know. */
export function readDevice(value: unknown): Device | null {
  return attempt(() => {
    const o = fields(value);
    if (o.platform === undefined)
      return {
        token: check(o.token, isAppleToken),
        environment: check(o.environment, isHost),
      };
    if (o.platform === "android")
      return { token: check(o.token, isAndroidToken), platform: "android" };
    if (o.platform !== "web") throw new Unreadable();
    const keys = fields(o.keys);
    return {
      token: check(o.token, isWebAddress),
      platform: "web",
      keys: {
        p256dh: check(keys.p256dh, isBrowserKey),
        auth: check(keys.auth, isBrowserSecret),
      },
    };
  });
}

/** The token of `POST /devices/forget`. The body does not say whose it is, and an Android phone's may be
 * anything an iPhone's may. A browser's is its address, which may be longer. */
export function readForgetDevice(value: unknown): string | null {
  return attempt(() =>
    check(
      fields(value).token,
      (v): v is string => isAndroidToken(v) || isWebAddress(v),
    ),
  );
}
