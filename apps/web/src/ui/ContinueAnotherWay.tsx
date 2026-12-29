// "Continue another way": the quiet tertiary path off the provider buttons, and the modal it opens.
// Two ways in: Hisbaan (a custom OIDC provider, the same OAuth machinery as Apple/Discord) and an
// email one-time code. Self-contained so it drops into every gate SignInButtons renders (the
// landing, the create gate, the invite gate, the spectate banner) without shifting those layouts:
// the trigger is one subdued link, the rest lives in a portal Dialog.
//
// Success is never read from a verify return (the port returns no session, types.ts): a verified
// session lands through identity.onChange exactly like OAuth. This component subscribes to that and
// closes itself the moment a session appears, so the app re-renders authenticated on its own.
//
// The email steps themselves are EmailFlow.tsx, which the browser extension's page shows too.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/web";
import type { Identity } from "../identity";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setOtpFlowMarker } from "./otpFlowMarker";
import type { OtpEmailState } from "./otpModalMachine";
import { initialEmailState } from "./otpModalMachine";
import { CTA, EmailFlow, QUIET_LINK } from "./EmailFlow";

export { QUIET_LINK } from "./EmailFlow";

const A = Copy.arrival;

/**
 * The subdued trigger plus its modal. Rendered by SignInButtons below the primary buttons.
 * `turnstileSiteKey` comes from config, threaded down to the email step so the captcha-gated send
 * carries a token; it is undefined in dev/local, where the send goes through without one.
 */
export function ContinueAnotherWay({
  identity,
  turnstileSiteKey,
  align = "center",
  className,
}: {
  identity: Identity;
  turnstileSiteKey?: string | undefined;
  /** Centred under a card's buttons, or at the start of a left-aligned page. */
  align?: "center" | "start";
  /** On the link, where a line of its own is not what it stands in. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  // Close the moment a session lands, however it landed (the Hisbaan redirect returns to a fresh
  // page, so that path closes by unmount; this covers the email verify, which resolves in place).
  useEffect(
    () =>
      identity.onChange((session) => {
        if (session !== null) setOpen(false);
      }),
    [identity],
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {/* A quiet underlined link, visually subordinate to the provider buttons and consistent with
          the calm "or" / guest treatment: no icon, muted text. Its box is a full 44px tall, so a
          thumb that reaches for it lands on it. */}
      <div
        className={cn(
          "flex",
          align === "start" ? "justify-start" : "justify-center",
        )}
      >
        <button
          type="button"
          className={cn(QUIET_LINK, className)}
          onClick={() => setOpen(true)}
        >
          {A.welcome.anotherWay}
        </button>
      </div>
      <DialogContent className="sm:max-w-sm">
        <ContinueAnotherWayBody
          identity={identity}
          open={open}
          turnstileSiteKey={turnstileSiteKey}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * The modal body, remounted per open (keyed on `open` by the parent's conditional content) so it
 * always opens on the chooser with no stale email or code. Two paths: Hisbaan, and the email code
 * sub-flow driven by the pure machine in otpModalMachine.ts.
 */
function ContinueAnotherWayBody({
  identity,
  open,
  turnstileSiteKey,
}: {
  identity: Identity;
  open: boolean;
  turnstileSiteKey?: string | undefined;
}) {
  // "chooser" is the two-path menu; once the user picks email we hand off to the machine's states.
  const [mode, setMode] = useState<"chooser" | "email">("chooser");
  const [hisbaanBusy, setHisbaanBusy] = useState(false);
  const [state, setState] = useState<OtpEmailState>(initialEmailState);

  // Reset to the chooser every time the modal reopens, so a reopened modal never resumes a half
  // typed code from a dismissed attempt.
  useEffect(() => {
    if (open) {
      setMode("chooser");
      setHisbaanBusy(false);
      setState(initialEmailState);
    }
  }, [open]);

  function onHisbaan(): void {
    setHisbaanBusy(true);
    // Redirects the page; a failure to even start (rare) drops the busy state so the button is live
    // again. No in-modal success state: the return lands on a fresh page and the app boots signed in.
    void identity
      .signInWithProvider("hisbaan")
      .catch(() => setHisbaanBusy(false));
  }

  if (mode === "chooser") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{A.welcome.anotherWayTitle}</DialogTitle>
          <DialogDescription>{A.welcome.anotherWayHint}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2.5">
          <Button
            variant="secondary"
            size="lg"
            className={CTA}
            disabled={hisbaanBusy}
            onClick={onHisbaan}
          >
            {hisbaanBusy
              ? A.signingIn
              : A.welcome.continueWith({ provider: "hisbaan" })}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className={CTA}
            onClick={() => setMode("email")}
          >
            {A.welcome.continueWith({ provider: "email" })}
          </Button>
        </div>
      </>
    );
  }

  return (
    <EmailFlow
      sender={identity}
      Intro={DialogIntro}
      onSending={markThisBrowser}
      state={state}
      setState={setState}
      turnstileSiteKey={turnstileSiteKey}
    />
  );
}

/** The email steps' heading and line, as this dialog's title and description. */
function DialogIntro({ title, hint }: { title: string; hint: string }) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{hint}</DialogDescription>
    </DialogHeader>
  );
}

/**
 * Set the same-browser marker BEFORE sending, so a magic-link finish (even one that outraces the
 * send) finds the marker and verifies silently on /auth/confirm. It keeps this page too, invite and
 * all, for the link to come back to.
 */
function markThisBrowser(email: string): void {
  const { pathname, search } = window.location;
  setOtpFlowMarker(email, Date.now(), `${pathname}${search}`);
}
