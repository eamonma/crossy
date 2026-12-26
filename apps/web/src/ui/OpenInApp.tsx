// "Already have the app? Open Crossy", on the pages behind a crew's link and a waiting room's. An iPhone
// build from before those opens and does nothing with their links, so the site association file leaves the
// links to the browser and whoever has the app is offered it here. The page is the only one who can tell
// that a press came to nothing: it is still being looked at.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/web";
import { cn } from "@/lib/utils";
import { QUIET_LINK } from "./ContinueAnotherWay";

/** Long enough for the phone to ask whether to open the app, and for the app to come up. */
const NOTHING_AFTER_MS = 2_000;

export function OpenInApp({ href }: { href: string }) {
  const [press, setPress] = useState<"none" | "waiting" | "nothing">("none");
  useEffect(() => {
    if (press !== "waiting") return;
    const timer = setTimeout(() => setPress("nothing"), NOTHING_AFTER_MS);
    const left = (): void => {
      if (document.visibilityState === "hidden") setPress("none");
    };
    document.addEventListener("visibilitychange", left);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", left);
    };
  }, [press]);
  return (
    <div className="flex flex-col items-start">
      <a
        href={href}
        className={cn(QUIET_LINK, "ph-no-capture")}
        onClick={() => setPress("waiting")}
      >
        {Copy.join.invite.openApp}
      </a>
      <p role="status" className="m-0 text-ui text-pretty text-text-muted">
        {press === "nothing" && Copy.join.invite.openAppNothing}
      </p>
    </div>
  );
}
