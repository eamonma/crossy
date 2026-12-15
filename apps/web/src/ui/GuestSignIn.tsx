// The guest sign-in path (Task M4/Turnstile): rendered by SignInButtons only when the caller
// has confirmed config.guestsEnabled and a Turnstile site key are both set. A tap swaps the button
// for an invisible Turnstile (appearance "interaction-only"): in the common case nothing shows and
// the token arrives on its own, signing the guest in right away, no second tap; the managed box
// only surfaces if Cloudflare forces an interactive challenge. The Identity port's signInGuest has
// no display-name field (types.ts), so a guest stays "Guest" here; naming would be an additive
// change to the port, out of scope for this pass.
import { useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { Copy } from "@crossy/copy/web";
import type { Identity } from "../identity";
import { Button } from "@/components/ui/button";

type Phase = "idle" | "verifying" | "joining";

const G = Copy.arrival.guest;

/** The sentence for a refused guest sign-in, keyed on the port's reason. */
export function guestRejectionOf(
  reason: "guests_disabled" | "provider_rejected",
): string {
  switch (reason) {
    case "guests_disabled":
      return G.unavailable;
    case "provider_rejected":
      return G.failed;
  }
}

export function GuestSignIn({
  identity,
  siteKey,
  onNotice,
  className = "w-full",
}: {
  identity: Identity;
  siteKey: string;
  onNotice: (message: string | null) => void;
  /** The guest button's size, matched to the sign-in buttons above it. */
  className?: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");

  function onSuccess(token: string): void {
    setPhase("joining");
    void identity.signInGuest({ captchaToken: token }).then((result) => {
      if (!result.ok) {
        onNotice(guestRejectionOf(result.reason));
        setPhase("idle");
      }
    });
  }

  function onFailure(): void {
    onNotice(G.checkFailed);
    setPhase("idle");
  }

  if (phase === "idle") {
    return (
      // "Watch": a guest seat is a spectator seat (DESIGN section 8), so the label
      // promises exactly what the click delivers.
      <Button
        variant="secondary"
        size="lg"
        className={className}
        onClick={() => {
          onNotice(null);
          setPhase("verifying");
        }}
      >
        {G.watch}
      </Button>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      {/* Invisible in the common case: appearance "interaction-only" keeps Cloudflare's managed box
          out of sight, and the token still arrives through onSuccess on its own. The widget only
          surfaces if Cloudflare forces an interactive challenge (rare), so the guest flow no longer
          shows the managed box. onSuccess/onError wiring is unchanged. */}
      <Turnstile
        siteKey={siteKey}
        onSuccess={onSuccess}
        onError={onFailure}
        onExpire={onFailure}
        options={{ size: "compact", appearance: "interaction-only" }}
      />
      <span className="text-caption text-text-subtle">
        {phase === "joining" ? G.joining : G.verifying}
      </span>
    </div>
  );
}
