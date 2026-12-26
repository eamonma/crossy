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
// The email send is captcha-gated when the project's Turnstile protection is on (GoTrue rejects
// /otp with captcha_failed otherwise): the email step renders an invisible Turnstile (the same
// managed widget GuestSignIn uses, appearance "interaction-only"), captures the single-use token
// via onSuccess, and threads it into sendEmailOtp. The token is reset before each send and resend
// so every request carries a fresh one. When no site key is configured (dev/local, mock) the
// widget is skipped and the send goes through with no token, so those paths still work.
import { useEffect, useId, useRef, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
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
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ErrorLine } from "./ErrorLine";
import { setOtpFlowMarker } from "./otpFlowMarker";
import type { OtpEmailState } from "./otpModalMachine";
import {
  backToEmail,
  initialEmailState,
  isCompleteCode,
  isPlausibleEmail,
  sanitizeCode,
  sendFailed,
  toCodeEntry,
  toSending,
  toVerifying,
  verifyFailed,
} from "./otpModalMachine";

const A = Copy.arrival;

/** The resend cooldown: long enough to not hammer the provider's rate limit, short enough to not
 *  strand a user whose first mail never arrived. */
const RESEND_COOLDOWN_SEC = 45;

/** The dialog's buttons: 48px tall with 16px words, the size of the sign-in buttons that open it. */
const CTA = "h-[3rem] w-full text-body";
/** A field 48px tall at 16px on every width: an iPad is wide and still zooms a smaller field. */
const FIELD = "h-[3rem] px-3 text-body md:text-body";
const FIELD_LABEL = "text-caption font-medium text-text-muted";
/** A quiet text control: underlined, muted, with a box a full 44px tall. */
export const QUIET_LINK =
  "inline-flex min-h-11 items-center rounded-3 text-ui text-text-subtle underline decoration-border decoration-[0.09em] underline-offset-[0.2em] outline-none transition-colors hover:text-text hover:decoration-text-muted focus-visible:ring-2 focus-visible:ring-focus-ring disabled:text-sand-9 disabled:decoration-transparent";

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
      identity={identity}
      state={state}
      setState={setState}
      turnstileSiteKey={turnstileSiteKey}
    />
  );
}

/** The email sub-flow: address entry, then the eight-digit code, with resend and a back action. */
function EmailFlow({
  identity,
  state,
  setState,
  turnstileSiteKey,
}: {
  identity: Identity;
  state: OtpEmailState;
  setState: (next: OtpEmailState) => void;
  turnstileSiteKey?: string | undefined;
}) {
  const emailId = useId();
  const codeId = useId();
  const [emailDraft, setEmailDraft] = useState("");
  const [codeDraft, setCodeDraft] = useState("");
  const [cooldown, setCooldown] = useState(0);
  // The latest Turnstile token, or null before one has arrived (or after a reset). Only meaningful
  // when a site key is configured; with no key the send never waits on it.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);
  const captchaGated = turnstileSiteKey !== undefined;

  // The resend cooldown ticks down once per second while it is above zero. It arms when a code is
  // first sent and after every resend, so the "Resend code" control is quiet until it is useful.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((n) => (n <= 1 ? 0 : n - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  async function requestCode(email: string): Promise<void> {
    // Snapshot and immediately clear the token: it is single-use, so once it is spent on this send
    // the next send (a resend) must wait on a fresh one. Reset the widget so it re-solves and hands
    // back a new token via onSuccess. With no site key there is no widget and no token to reset.
    const token = captchaToken;
    if (captchaGated) {
      setCaptchaToken(null);
      turnstileRef.current?.reset();
    }
    setState(toSending(email));
    // Set the same-browser marker BEFORE sending, so a magic-link finish (even one that outraces
    // this resolve) finds the marker and verifies silently on /auth/confirm.
    // It keeps this page too, invite and all, for the link to come back to.
    const { pathname, search } = window.location;
    setOtpFlowMarker(email, Date.now(), `${pathname}${search}`);
    const result = await identity.sendEmailOtp(
      email,
      token !== null ? { captchaToken: token } : undefined,
    );
    if (result.ok) {
      setState(toCodeEntry(email));
      setCodeDraft("");
      setCooldown(RESEND_COOLDOWN_SEC);
    } else {
      setState(sendFailed(result.reason));
    }
  }

  async function submitCode(email: string, code: string): Promise<void> {
    setState(toVerifying(email));
    const result = await identity.verifyEmailOtp({ email, token: code });
    // On ok nothing to do here: the session lands through identity.onChange and the modal closes
    // itself (ContinueAnotherWay's subscription). Only a failure needs handling.
    if (!result.ok) setState(verifyFailed(email, result.reason));
  }

  // The invisible captcha, rendered inside the email step when a site key is configured. Appearance
  // "interaction-only" keeps Cloudflare's managed box out of sight and out of the layout: the token
  // arrives on its own through onSuccess in the common case, and the box only surfaces if Cloudflare
  // forces an interactive challenge. A width-zero, height-zero container keeps it off the layout.
  const captcha =
    turnstileSiteKey !== undefined ? (
      <div aria-hidden className="h-0 w-0 overflow-hidden">
        <Turnstile
          ref={turnstileRef}
          siteKey={turnstileSiteKey}
          onSuccess={(token) => setCaptchaToken(token)}
          onExpire={() => setCaptchaToken(null)}
          onError={() => setCaptchaToken(null)}
          options={{ size: "compact", appearance: "interaction-only" }}
        />
      </div>
    ) : null;
  // With a site key, the send waits on a fresh token; with none, it never does. Cleared to null on
  // spend/expire/error, so the button re-disables until the widget hands back a new one.
  const captchaReady = !captchaGated || captchaToken !== null;

  if (state.step === "emailEntry" || state.step === "sending") {
    const sending = state.step === "sending";
    const ready = isPlausibleEmail(emailDraft);
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || sending || !captchaReady) return;
          void requestCode(emailDraft.trim());
        }}
      >
        <DialogHeader>
          <DialogTitle>{A.email.title}</DialogTitle>
          <DialogDescription>{A.email.hint}</DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex flex-col gap-3">
          {/* A printed label: a placeholder is gone the moment typing starts. */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={emailId} className={FIELD_LABEL}>
              {A.email.field}
            </label>
            <Input
              id={emailId}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="send"
              autoFocus
              placeholder={A.email.placeholder}
              value={emailDraft}
              disabled={sending}
              aria-invalid={state.step === "emailEntry" && state.error !== null}
              onChange={(e) => setEmailDraft(e.target.value)}
              className={FIELD}
            />
          </div>
          {state.step === "emailEntry" && state.error !== null && (
            <ErrorLine>{state.error}</ErrorLine>
          )}
          <Button
            type="submit"
            variant="inverse"
            size="lg"
            className={CTA}
            disabled={!ready || sending || !captchaReady}
          >
            {sending ? A.email.sending : A.email.send}
          </Button>
        </div>
        {captcha}
      </form>
    );
  }

  // codeEntry or verifying: both show the code field; verifying only disables it.
  const email = state.email;
  const verifying = state.step === "verifying";
  const ready = isCompleteCode(codeDraft);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || verifying) return;
        void submitCode(email, sanitizeCode(codeDraft));
      }}
    >
      <DialogHeader>
        <DialogTitle>{A.code.title}</DialogTitle>
        <DialogDescription>{A.code.hint({ email })}</DialogDescription>
      </DialogHeader>
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={codeId} className={FIELD_LABEL}>
            {A.code.field}
          </label>
          <Input
            id={codeId}
            inputMode="numeric"
            autoComplete="one-time-code"
            enterKeyHint="done"
            autoFocus
            maxLength={8}
            placeholder={A.code.placeholder}
            value={codeDraft}
            disabled={verifying}
            aria-invalid={state.step === "codeEntry" && state.error !== null}
            onChange={(e) => setCodeDraft(sanitizeCode(e.target.value))}
            className={cn(
              FIELD,
              "text-center text-lead tracking-[0.3em] tabular-nums md:text-lead",
            )}
          />
        </div>
        {state.step === "codeEntry" && state.error !== null && (
          <ErrorLine>{state.error}</ErrorLine>
        )}
        <Button
          type="submit"
          variant="inverse"
          size="lg"
          className={CTA}
          disabled={!ready || verifying}
        >
          {verifying ? A.code.verifying : A.code.verify}
        </Button>
        {/* Two quiet controls, each a 44px target. They wrap rather than collide at 320px once
            the countdown is in, and the countdown's digits hold their width. */}
        <div className="-my-1 flex flex-wrap items-center justify-between gap-x-4">
          <button
            type="button"
            className={cn(QUIET_LINK, "tabular-nums")}
            disabled={cooldown > 0 || verifying || !captchaReady}
            onClick={() => void requestCode(email)}
          >
            {cooldown > 0
              ? A.code.resendIn({ seconds: cooldown })
              : A.code.resend}
          </button>
          <button
            type="button"
            className={QUIET_LINK}
            disabled={verifying}
            onClick={() => {
              setCodeDraft("");
              setState(backToEmail());
            }}
          >
            {A.code.differentEmail}
          </button>
        </div>
      </div>
      {captcha}
    </form>
  );
}
