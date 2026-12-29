// The magic-link landing (`/auth/confirm`). A code-or-link email carries a link here with
// `token_hash` and `type` on the query string. Whether we verify it silently turns on the
// same-browser marker (otpFlowMarker): a link clicked in the SAME browser that started the flow is
// this device finishing its own sign-in, so we verify at once (the Claude.ai behavior). A link
// opened in a DIFFERENT browser (a phone tap of a link the desktop requested) is not auto-verified:
// signing in the wrong device is the failure mode this gate exists to prevent. We show calm
// guidance to finish on the original device with the code, plus one explicit escape hatch to sign
// in here anyway. On a phone or tablet the likelier story is a link that opened in a browser
// instead of the app (a mail app's in-app browser, or Android before App Links), so there the
// guidance leads with a crossy:// hand-off into the app and keeps signing in here second.
//
// Success lands through identity.onChange like every other sign-in, so the marker is cleared and
// the person goes back to the page they asked for the link on, or home when this browser did not ask; nothing reads a session from the verify return (types.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Identity } from "../identity";
import type { Navigate } from "../nav";
import { homeHref } from "../nav";
import { Button } from "@/components/ui/button";
import { SIGN_IN_CTA } from "./AuthBar";
import { SceneControls, SceneIntro, SceneShell } from "./scene/SceneShell";
import type { AppConfig } from "../config/config";
import {
  clearOtpFlowMarker,
  hasExtensionOtpMarker,
  hasOtpFlowMarker,
  readOtpFlowMarker,
} from "./otpFlowMarker";
import { otpErrorOf } from "./otpModalMachine";
import { Copy } from "@crossy/copy/web";
import { buildConfirmAppLink } from "../domain/confirm";
import { canHaveCrossyApp } from "../lib/platform";

const C = Copy.arrival.confirm;

/** The verify lifecycle on this page. `guidance` is the cross-device state: no marker, so we wait
 *  for an explicit "sign in here anyway" rather than auto-verifying. `missing` is a malformed link
 *  with no token to verify. */
export type ConfirmState =
  | { step: "verifying" }
  | { step: "guidance" }
  /** The email was the browser extension's, asked for in this browser: the code signs it in, the link
   *  cannot, and using the link here would spend the code. */
  | { step: "extension" }
  | { step: "missing" }
  | { step: "error"; message: string };

export function AuthConfirm({
  identity,
  params,
  navigate,
}: {
  identity: Identity;
  /** Accepted for a stable call signature across the signed-out surfaces; unused here. */
  config: AppConfig;
  params: URLSearchParams;
  navigate: Navigate;
}) {
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const hasToken = tokenHash !== null && tokenHash !== "";
  // The app hand-off, offered only where a native app can exist (desktop keeps today's guidance).
  const appLink = canHaveCrossyApp(
    navigator.userAgent,
    navigator.maxTouchPoints,
  )
    ? buildConfirmAppLink({ tokenHash, type })
    : null;

  // The initial state is decided once, synchronously: a missing token is a dead link; a present
  // token with the marker verifies straight away; a present token without the marker waits on the
  // escape hatch. Computed in the initializer so the first paint is already correct.
  const [state, setState] = useState<ConfirmState>(() => {
    if (!hasToken) return { step: "missing" };
    if (hasExtensionOtpMarker()) return { step: "extension" };
    return hasOtpFlowMarker() ? { step: "verifying" } : { step: "guidance" };
  });

  // True only when we entered on the same-browser (marker present) path, which starts in
  // "verifying": the effect below then kicks the one auto-verify. The cross-device path starts in
  // "guidance" and waits for the explicit escape hatch instead.
  const autoVerify = useRef(state.step === "verifying");

  // A verified session goes back to where the link was asked for. onChange is the single success path (OAuth and email
  // both), so this is where the confirm route leaves for the app, clearing the marker on the way.
  useEffect(
    () =>
      identity.onChange((session) => {
        if (session !== null) {
          const from = readOtpFlowMarker()?.from;
          clearOtpFlowMarker();
          navigate(from ?? homeHref(params));
        }
      }),
    [identity, navigate, params],
  );

  // Guard the verify against StrictMode's double-invoke and a manual escape-hatch re-entry, so the
  // same token is never verified twice. A useCallback keeps it a stable effect dependency.
  const verifying = useRef(false);

  const verify = useCallback(async (): Promise<void> => {
    if (verifying.current || tokenHash === null) return;
    verifying.current = true;
    setState({ step: "verifying" });
    const result = await identity.verifyEmailLink({
      tokenHash,
      type: type ?? "email",
    });
    // On ok the onChange effect above navigates home; only a failure needs a message here.
    if (!result.ok) {
      verifying.current = false;
      setState({
        step: "error",
        message: otpErrorOf(result.reason, "verify"),
      });
    }
  }, [identity, tokenHash, type]);

  // On the same-browser path (marker present) the initial state is already "verifying", so kick the
  // verify off once. The ref keeps it idempotent under StrictMode's double mount; the escape hatch
  // calls the same verify for the cross-device path.
  useEffect(() => {
    if (autoVerify.current) {
      autoVerify.current = false;
      void verify();
    }
  }, [verify]);

  return (
    <SceneShell page="confirm" onHome={() => navigate(homeHref(params))}>
      <ConfirmBody
        state={state}
        appLink={appLink}
        onVerifyHere={() => void verify()}
        onHome={() => navigate(homeHref(params))}
      />
    </SceneShell>
  );
}

/** The page's words and actions per state, in the Scene's type: a heading, its line, and the
 *  buttons held to a button's width. */
export function ConfirmBody({
  state,
  appLink,
  onVerifyHere,
  onHome,
}: {
  state: ConfirmState;
  /** The crossy:// hand-off, or null where no native app can exist. */
  appLink: string | null;
  onVerifyHere: () => void;
  onHome: () => void;
}) {
  const page = (title: string, body: string, actions?: React.ReactNode) => (
    <>
      <SceneIntro hero={false} title={title} body={body} />
      {actions !== undefined && <SceneControls>{actions}</SceneControls>}
    </>
  );
  const button = (label: string, onClick: () => void) => (
    <Button
      variant="secondary"
      size="lg"
      className={SIGN_IN_CTA}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  if (state.step === "verifying") return page(Copy.arrival.signingIn, C.wait);

  if (state.step === "extension")
    return page(C.otherTab.title, C.otherTab.body);

  if (state.step === "guidance" && appLink !== null) {
    // A phone or tablet: the app is the likelier destination, so it leads, in ink (the only gold
    // on the page is the cell beside him). The body names the other story (started on a
    // computer) without claiming it.
    return page(
      C.app.title,
      C.app.body,
      <>
        <Button asChild variant="inverse" size="lg" className={SIGN_IN_CTA}>
          <a href={appLink}>{C.app.openInApp}</a>
        </Button>
        {button(C.otherDevice.signInHere, onVerifyHere)}
      </>,
    );
  }

  if (state.step === "guidance") {
    // The safety valve: this browser can take over the sign-in if the original device is gone.
    return page(
      C.otherDevice.title,
      C.otherDevice.body,
      button(C.otherDevice.signInHere, onVerifyHere),
    );
  }

  if (state.step === "missing")
    return page(C.incomplete.title, C.incomplete.body, button(C.back, onHome));

  return page(C.failed, state.message, button(C.back, onHome));
}
