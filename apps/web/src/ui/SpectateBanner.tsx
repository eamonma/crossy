// Spectate treatment (audit gap 8): not a parallel UI, just one deliberate signal over the exact
// board and toolbar a solver sees. The multiplayer cursor is the product, so a spectator still
// watches the same lively grid; input stays suppressed until they hold a solver seat.
//
// Two states share one dashed-underlined bar. A full account is one tap from solving, so it reads
// as an invitation to upgrade. A guest can never hold solver or host (DESIGN.md section 8, server
// FULL_ACCOUNT_REQUIRED), so the bar states the honest deal instead: solving needs an account, and
// a tap starts that sign-in with either provider, or opens the other ways (ContinueAnotherWay). Copy never surfaces an error code.
//
// The guest's line is one message, room.spectator.signIn, split at its two args (richText.ts): each
// provider button sits where the message puts its name. Discord and Apple are brand names.
import { Copy } from "@crossy/copy/web";
import type { Identity } from "../identity";
import { ContinueAnotherWay } from "./ContinueAnotherWay";
import { richParts } from "./richText";

const PROVIDERS = { first: "Discord", second: "Apple" } as const;

export function SpectateBanner({
  guest,
  onUpgrade,
  onSignIn,
  onAppleSignIn,
  upgrading,
  signingIn,
  failed = null,
  anotherWay,
}: {
  /** True for a guest (or a stale client the server refused): show the sign-in deal, not upgrade. */
  guest: boolean;
  onUpgrade: () => void;
  onSignIn: () => void;
  onAppleSignIn: () => void;
  upgrading: boolean;
  signingIn: boolean;
  /** Why the last Join in did not happen. It stands where Watching was until the next try. */
  failed?: string | null;
  /** What the other ways to sign in need, an email code among them. They follow the two providers. */
  anotherWay?: { identity: Identity; turnstileSiteKey?: string | undefined };
}) {
  if (guest) {
    return (
      <div className="w-full flex flex-wrap items-center justify-center gap-x-2 px-4 py-2 bg-gold-3 border-b border-dashed border-border-dashed text-ui">
        {signingIn ? (
          <span className="text-text-muted">
            {Copy.room.spectator.signingIn}
          </span>
        ) : (
          richParts(Copy.room.spectator.signIn, ["first", "second"]).map(
            (part, i) =>
              "arg" in part ? (
                <button
                  key={part.arg}
                  type="button"
                  onClick={part.arg === "first" ? onSignIn : onAppleSignIn}
                  disabled={signingIn}
                  className="font-medium text-text underline decoration-dashed underline-offset-4 disabled:opacity-70"
                >
                  {PROVIDERS[part.arg]}
                </button>
              ) : (
                // The flex gap spaces the pieces, so the text's own edge spaces go.
                <span key={i} className="text-text-muted">
                  {part.text.trim()}
                </span>
              ),
          )
        )}
        {/* As tall as a thumb, without making the bar so. */}
        {!signingIn && anotherWay !== undefined && (
          <ContinueAnotherWay {...anotherWay} className="-my-3" />
        )}
      </div>
    );
  }

  const problem = upgrading ? null : failed;
  return (
    <>
      <button
        type="button"
        onClick={onUpgrade}
        disabled={upgrading}
        className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gold-3 border-b border-dashed border-border-dashed text-ui disabled:opacity-70"
      >
        <span
          className={
            problem === null ? "text-text-muted" : "text-start text-danger-text"
          }
        >
          {problem ??
            (upgrading
              ? Copy.room.spectator.joining
              : Copy.room.spectator.status)}
        </span>
        {!upgrading && (
          <span className="shrink-0 font-medium text-text underline decoration-dashed underline-offset-4">
            {Copy.room.spectator.joinIn}
          </span>
        )}
      </button>
      {/* A button's own words are not announced when they change, so this says them. */}
      {problem !== null && (
        <p role="alert" className="sr-only">
          {problem}
        </p>
      )}
    </>
  );
}
