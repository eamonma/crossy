// The email page the browser extension opens (`/auth/ext/email`; apps/extension/DESIGN.md, "Email").
// An extension's own page may not load Turnstile, and the send needs it, so the address and the code
// are typed here. The page emails the code and hands the typed one to the extension, which checks it
// and keeps its own session. This page checks nothing and holds no session: it never builds the
// identity, and what it keeps is an address in this tab and a note for the email's link.
import { useEffect, useRef, useState } from "react";
import { Copy } from "@crossy/copy/web";
import type { AppConfig } from "../config/config";
import { requestEmailCode } from "../identity/emailCode";
import { EmailFlow } from "../ui/EmailFlow";
import type { EmailCodeSender } from "../ui/EmailFlow";
import {
  clearExtensionOtpMarker,
  setExtensionOtpMarker,
} from "../ui/otpFlowMarker";
import { initialEmailState, toCodeEntry } from "../ui/otpModalMachine";
import type { OtpEmailState } from "../ui/otpModalMachine";
import { SceneControls, SceneIntro, SceneShell } from "../ui/scene/SceneShell";
import { connectToExtension } from "./bridge";
import type { ExtensionLink, ExtensionLinkState } from "./bridge";
import { forgetSentTo, rememberSentTo, sentTo } from "./sentTo";

const X = Copy.arrival.extensionEmail;

export function ExtensionEmail({
  config,
  connect = connectToExtension,
  send = (email, options) =>
    requestEmailCode(email, options, {
      supabaseUrl: config.supabaseUrl,
      publishableKey: config.supabasePublishableKey,
      origin: window.location.origin,
    }),
}: {
  config: AppConfig;
  connect?: typeof connectToExtension;
  send?: EmailCodeSender["sendEmailOtp"];
}) {
  const [link, setLink] = useState<ExtensionLinkState | "done" | null>(null);
  // A phone drops a tab while its owner reads their mail; the reload comes back to the code.
  const [state, setState] = useState<OtpEmailState>(() => {
    const email = sentTo();
    return email === null ? initialEmailState : toCodeEntry(email);
  });
  const extension = useRef<ExtensionLink | null>(null);

  // One connection for the page's life; `connect` is a seam for tests and does not change.
  const connectOnce = useRef(connect);
  useEffect(() => {
    const opened = connectOnce.current((next) =>
      // The extension stops waiting once it has signed in, and that is not an ending.
      setLink((now) => (now === "done" ? now : next)),
    );
    extension.current = opened;
    return () => opened.close();
  }, []);

  const sender: EmailCodeSender = {
    async sendEmailOtp(email, options) {
      const sent = await send(email, options);
      if (sent.ok) rememberSentTo(email);
      return sent;
    },
    async verifyEmailOtp({ email, token }) {
      const result =
        (await extension.current?.handOver(email, token)) ?? "ended";
      if (result === "ok" || result === "ended") {
        forgetSentTo();
        clearExtensionOtpMarker();
        setLink(result === "ok" ? "done" : "ended");
        return result === "ok"
          ? { ok: true }
          : { ok: false, reason: "unknown", message: result };
      }
      return {
        ok: false,
        reason: result === "rejected" ? "invalid_code" : result,
        message: result,
      };
    },
  };

  return (
    <SceneShell page="confirm">
      {link === "waiting" && (
        <SceneControls>
          <EmailFlow
            sender={sender}
            Intro={PageIntro}
            onSending={() => setExtensionOtpMarker()}
            state={state}
            setState={setState}
            turnstileSiteKey={config.turnstileSiteKey}
          />
        </SceneControls>
      )}
      {link !== null && link !== "waiting" && (
        <SceneIntro hero={false} title={X[link].title} body={X[link].body} />
      )}
    </SceneShell>
  );
}

function PageIntro({ title, hint }: { title: string; hint: string }) {
  return <SceneIntro hero={false} title={title} body={hint} />;
}
