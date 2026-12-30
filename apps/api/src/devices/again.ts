// A browser whose maker does not know it yet (PROTOCOL.md section 12d, "In a browser"). Somebody turns
// notifications on, and for some seconds the maker that has just given the address answers that it is gone.
// So one registered lately is sent to again, by itself, and `forgetDead` leaves it alone.
import { isWeb } from "@crossy/protocol";
import type { Device } from "@crossy/protocol";
import type { Pushed } from "../crews/push";

/** Each wait before a new browser is sent to again. Ten seconds is the longest a new address was unknown. */
export const AGAIN_AFTER_MS: readonly number[] = [4_000, 8_000];

export async function sendWithPatience({
  devices,
  send,
  registeredLately,
  pause,
}: {
  readonly devices: readonly Device[];
  /** `again` is false the first time. */
  readonly send: (
    devices: readonly Device[],
    again: boolean,
  ) => Promise<Pushed>;
  /** Which of these browsers' addresses are new. */
  readonly registeredLately: (
    addresses: readonly string[],
  ) => Promise<readonly string[]>;
  readonly pause: (ms: number) => Promise<void>;
}): Promise<Pushed> {
  let all = await send(devices, false);
  for (const ms of AGAIN_AFTER_MS) {
    const gone = devices.filter((d) => isWeb(d) && all.dead.includes(d.token));
    if (gone.length === 0) break;
    const lately = await registeredLately(gone.map(({ token }) => token));
    if (lately.length === 0) break;
    await pause(ms);
    const next = await send(
      gone.filter(({ token }) => lately.includes(token)),
      true,
    );
    all = {
      sent: all.sent + next.sent,
      failed: all.failed + next.failed,
      dead: [...all.dead.filter((one) => !lately.includes(one)), ...next.dead],
    };
  }
  return all;
}
