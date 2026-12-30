// The open puzzle's desk (@crossy/studio-desk), for as long as its page is up.
import { useLayoutEffect, useState } from "react";
import { createDesk, createSearchedPuzzles } from "@crossy/studio-desk";
import type { Clock, Desk, DeskDeps } from "@crossy/studio-desk";
import type { DeviceServices } from "../contracts";

/** The page's own time. */
export const pageClock = (now: () => number): Clock => ({
  now,
  elapsed: () => performance.now(),
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
});

export function useDesk(
  store: DeskDeps["store"],
  device: {
    readonly services: Pick<
      DeviceServices,
      "fill" | "preferences" | "ownWords"
    >;
    readonly storage: Storage | null;
    readonly now: () => number;
  },
  also: DeskDeps["also"] = [],
): Desk {
  const [desk] = useState(() =>
    createDesk({
      store,
      also,
      fill: device.services.fill,
      preferences: device.services.preferences,
      ownWords: device.services.ownWords,
      searched: createSearchedPuzzles(device.storage),
      clock: pageClock(device.now),
      newSeed: () => Math.floor(Math.random() * 2 ** 31),
    }),
  );
  // A layout effect, so letters that are waiting go in before the puzzle closes and is saved. The
  // window hears that the page is going before anything that then writes the puzzle down.
  useLayoutEffect(() => {
    const { placeNow } = desk.autofill;
    const close = desk.open();
    const hidden = (): void => {
      if (document.visibilityState === "hidden") placeNow();
    };
    window.addEventListener("visibilitychange", hidden, true);
    window.addEventListener("pagehide", placeNow, true);
    return () => {
      window.removeEventListener("visibilitychange", hidden, true);
      window.removeEventListener("pagehide", placeNow, true);
      close();
    };
  }, [desk]);
  return desk;
}
