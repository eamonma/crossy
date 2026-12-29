// The email steps: the address, then the eight-digit code, driven by the pure machine in
// otpModalMachine.ts. Two places show them: the "Continue another way" dialog, and the page the
// browser extension opens (extensionEmail/ExtensionEmail.tsx). Each brings its own sender and its
// own heading, and says what happens on success; nothing here reads or makes a session.
//
// The send is captcha-gated when the project's Turnstile protection is on (GoTrue rejects /otp with
// captcha_failed otherwise): this renders an invisible Turnstile (the same managed widget
// GuestSignIn uses, appearance "interaction-only"), captures the single-use token via onSuccess, and
// threads it into sendEmailOtp. The token is reset before each send and resend so every request
// carries a fresh one. When no site key is configured (dev/local, mock) the widget is skipped and
// the send goes through with no token, so those paths still work.
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentType } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { Copy } from "@crossy/copy/web";
import type { Identity } from "../identity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ErrorLine } from "./ErrorLine";
import type { OtpEmailState } from "./otpModalMachine";
import {
  backToEmail,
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

/** What the steps need: a way to email a code, and somewhere to hand the typed one. */
export type EmailCodeSender = Pick<Identity, "sendEmailOtp" | "verifyEmailOtp">;

/** The resend cooldown: long enough to not hammer the provider's rate limit, short enough to not
 *  strand a user whose first mail never arrived. */
const RESEND_COOLDOWN_SEC = 45;

/** The dialog's buttons: 48px tall with 16px words, the size of the sign-in buttons that open it. */
export const CTA = "h-[3rem] w-full text-body";
/** A field 48px tall at 16px on every width: an iPad is wide and still zooms a smaller field. */
const FIELD = "h-[3rem] px-3 text-body md:text-body";
const FIELD_LABEL = "text-caption font-medium text-text-muted";
/** A quiet text control: underlined, muted, with a box a full 44px tall. */
export const QUIET_LINK =
  "inline-flex min-h-11 items-center rounded-3 text-ui text-text-subtle underline decoration-border decoration-[0.09em] underline-offset-[0.2em] outline-none transition-colors hover:text-text hover:decoration-text-muted focus-visible:ring-2 focus-visible:ring-focus-ring disabled:text-sand-9 disabled:decoration-transparent";

/** The email sub-flow: address entry, then the eight-digit code, with resend and a back action. */
export function EmailFlow({
  sender,
  Intro,
  onSending,
  state,
  setState,
  turnstileSiteKey,
}: {
  sender: EmailCodeSender;
  /** How the place it stands in sets the heading and the line under it. */
  Intro: ComponentType<{ title: string; hint: string }>;
  /** Called with the address just before each send. */
  onSending: (email: string) => void;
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
    onSending(email);
    const result = await sender.sendEmailOtp(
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
    const result = await sender.verifyEmailOtp({ email, token: code });
    // On ok nothing to do here: the caller takes these steps away (the dialog when a session lands,
    // the extension's page when the extension has signed itself in). Only a failure needs handling.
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
        <Intro title={A.email.title} hint={A.email.hint} />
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
      <Intro title={A.code.title} hint={A.code.hint({ email })} />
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
