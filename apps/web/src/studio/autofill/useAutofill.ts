// The open puzzle's autofill session, for as long as its page is up.
import { useLayoutEffect, useState } from "react";
import type { DeviceServices } from "../contracts";
import { createSearchedPuzzles } from "./searched";
import { createAutofillSession } from "./session";
import type { AutofillDeps, OwnedAutofillSession } from "./session";

export function useAutofill(
  studio: AutofillDeps["studio"],
  device: {
    readonly services: Pick<
      DeviceServices,
      "fill" | "preferences" | "ownWords"
    >;
    readonly storage: Storage | null;
    readonly now: () => number;
  },
): OwnedAutofillSession {
  const [session] = useState(() =>
    createAutofillSession({
      studio,
      fill: device.services.fill,
      preferences: device.services.preferences,
      ownWords: device.services.ownWords,
      searched: createSearchedPuzzles(device.storage),
      now: device.now,
    }),
  );
  // A layout effect, so letters that are waiting go in before the puzzle closes and is saved. The
  // window hears that the page is going before anything that then writes the puzzle down.
  useLayoutEffect(() => {
    const close = session.open();
    const hidden = (): void => {
      if (document.visibilityState === "hidden") session.placeNow();
    };
    window.addEventListener("visibilitychange", hidden, true);
    window.addEventListener("pagehide", session.placeNow, true);
    return () => {
      window.removeEventListener("visibilitychange", hidden, true);
      window.removeEventListener("pagehide", session.placeNow, true);
      close();
    };
  }, [session]);
  return session;
}
