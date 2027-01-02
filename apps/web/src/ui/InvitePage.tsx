// A room's link, opened by somebody who is not signed in. Each way in says what it leads to where it is
// pressed: signing in to solve, or watching as a guest. A link without an invite only lets back in whoever
// is in the room already.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { AppConfig } from "../config/config";
import { buildAppLink, buildIosAppUrl } from "../domain/invite";
import type { Identity } from "../identity";
import { isAppleMobile } from "../lib/platform";
import { cn } from "@/lib/utils";
import { SIGN_IN_CTA, SignInButtons } from "./AuthBar";
import { QUIET_LINK } from "./ContinueAnotherWay";
import { WordedRule } from "./primitives";
import { SceneControls, SceneIntro, SceneShell } from "./scene/SceneShell";

const J = Copy.join.invite;

export function InvitePage({
  gameId,
  code,
  identity,
  config,
  inShell,
  onHome,
}: {
  gameId: string;
  /** The invite in the link. */
  code: string | null;
  identity: Identity;
  config: AppConfig;
  /** Beside the app's sidebar, in a frame of its own. */
  inShell: boolean;
  onHome: () => void;
}) {
  const invited = code !== null;
  const isIos = isAppleMobile(navigator.userAgent, navigator.maxTouchPoints);
  const invite = (
    <>
      <SceneIntro title={J.title} body={invited ? J.body : J.bodyWithoutCode} />
      <SceneControls>
        {isIos && <GetTheApp gameId={gameId} code={code} />}
        <SignInButtons
          identity={identity}
          config={config}
          lead={invited ? J.signIn : undefined}
          allowGuest={invited}
          align="start"
          providerTone={isIos ? "secondary" : "primary"}
        />
      </SceneControls>
    </>
  );
  return inShell ? (
    <ShellGate>
      <div className="enter flex flex-col gap-6">{invite}</div>
    </ShellGate>
  ) : (
    <SceneShell page="invite" onHome={onHome}>
      {invite}
    </SceneShell>
  );
}

/**
 * Over the ways in on the web, on an iPhone or iPad. Somebody signed out there almost never has the app,
 * which is in TestFlight alone, so installing it leads: the /ios page, which stays in the browser and is
 * handed the code so that it can offer a way back in afterwards. Whoever has the app already gets a
 * crossy:// link, since a universal link does not fire for a tap in Safari on the same domain, or in a chat
 * app's own browser, which is where this page mostly opens. Without a code that link would lead nowhere, so
 * it is not there.
 */
function GetTheApp({ gameId, code }: { gameId: string; code: string | null }) {
  const appLink = buildAppLink({ gameId, code });
  return (
    <div className="mb-1.5 flex flex-col gap-2.5">
      {/* In ink: the only gold on the page is his cell. The sign-in buttons step down a tier below it, so
          the screen keeps one primary. */}
      <Button asChild variant="inverse" size="lg" className={SIGN_IN_CTA}>
        <a href={buildIosAppUrl({ code })}>{J.getApp}</a>
      </Button>
      {appLink !== null && (
        <a href={appLink} className={cn(QUIET_LINK, "self-start")}>
          {J.openApp}
        </a>
      )}
      <WordedRule>{J.orWeb}</WordedRule>
    </div>
  );
}

/** The gate's frame beside the app's sidebar, which is the chrome there, so the gate is centred in what
 * is left. */
function ShellGate({ children }: { children: ReactNode }) {
  return (
    <main className="relative h-full flex items-center justify-center px-4 py-6 overflow-y-auto">
      <div className="absolute left-3 top-3 hidden md:block">
        <SidebarTrigger />
      </div>
      <div className="w-full max-w-md pb-9">{children}</div>
    </main>
  );
}
