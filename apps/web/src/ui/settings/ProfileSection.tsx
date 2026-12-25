// Profile (design/settings/UX.md, "Web: one column"): the avatar, the name in the sans at lead
// size, "Signed in with …" beneath, and an inline Edit. Validation, sanitizing, and the error mapping
// are unchanged (docs/design/name-onboarding.md); the strings are the catalog's. The avatar initial
// follows the draft while editing. A guest sees "Guest", read-only, and the guest footer.
import { initialOf } from "@crossy/protocol";
import { useState } from "react";
import type {
  Identity,
  IdentitySession,
  SetDisplayNameReason,
} from "../../identity";
import {
  canonicalizeDisplayName,
  isCompleteDisplayName,
  sanitizeDisplayName,
} from "../../profile/name";
import { displayNameErrorOf } from "../onboardingMachine";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy } from "@crossy/copy/web";
import { accountLineOf } from "./copy";
import { cx } from "../primitives";
import { Footnote, InlineError, Spinner } from "./layout";

const COPY = Copy.settings.profile;

export function ProfileSection({
  identity,
  session,
}: {
  identity: Identity;
  session: IdentitySession;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session.displayName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SetDisplayNameReason | null>(null);

  const guest = session.isAnonymous;
  const name = guest ? Copy.common.guest : session.displayName;
  const source = editing ? draft : name;
  // A neutral "Y" (you) while a permanent account has no name yet.
  const initial = initialOf(source) || "Y";
  const ready = isCompleteDisplayName(draft);

  function beginEdit(): void {
    setDraft(session.displayName);
    setError(null);
    setEditing(true);
  }

  function cancel(): void {
    setEditing(false);
    setError(null);
  }

  async function save(): Promise<void> {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    const result = await identity.setDisplayName(
      canonicalizeDisplayName(draft),
    );
    setSaving(false);
    if (result.ok) {
      // The adapter adopted the canonical name and fired onChange; the page re-renders with it.
      setEditing(false);
      return;
    }
    setError(result.reason);
  }

  return (
    <section id="profile" aria-label={COPY.title}>
      {/* On a phone Edit stands on the name's row. The field takes that row whole, and Save and Cancel stand
          where the account's line was, so what is under them hardly moves. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:flex sm:gap-x-4">
        <Avatar
          size="lg"
          className={cx("size-[3.5rem]", editing && "max-sm:row-span-2")}
          aria-hidden
        >
          {session.avatarUrl !== null && (
            <AvatarImage src={session.avatarUrl} alt="" />
          )}
          <AvatarFallback className="bg-gold-4 text-title font-medium text-gold-11">
            {initial}
          </AvatarFallback>
        </Avatar>

        <div
          className={cx("min-w-0 sm:flex-1", editing && "max-sm:col-span-2")}
        >
          {editing ? (
            <Input
              autoFocus
              value={draft}
              disabled={saving}
              aria-label={COPY.name}
              aria-invalid={error !== null}
              maxLength={80}
              placeholder={Copy.common.displayName.prompt}
              autoComplete="nickname"
              variant="displayName"
              onChange={(e) => {
                setDraft(sanitizeDisplayName(e.target.value));
                if (error !== null) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void save();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancel();
                }
              }}
            />
          ) : (
            <div className="flex min-h-7 items-center">
              <span
                className={cx(
                  "min-w-0 font-sans text-lead font-medium break-words sm:truncate",
                  name === "" ? "text-text-subtle" : "text-text",
                )}
              >
                {name === "" ? COPY.addName : name}
              </span>
            </div>
          )}
          <div
            className={cx(
              "mt-0.5 text-ui text-text-muted",
              editing && "max-sm:hidden",
            )}
          >
            {accountLineOf(session)}
          </div>
        </div>

        {!guest && (
          // With room, the slot is as wide for Edit as for Save and Cancel, so the name never moves.
          <div
            className={cx(
              "flex items-center gap-1.5 sm:ml-auto sm:w-40 sm:shrink-0 sm:justify-end",
              editing && "max-sm:col-span-2",
            )}
          >
            {editing ? (
              <>
                <Button
                  variant="inverse"
                  size="lg"
                  className="relative"
                  disabled={!ready || saving}
                  aria-busy={saving}
                  onClick={() => void save()}
                >
                  <span className={saving ? "opacity-0" : undefined}>
                    {COPY.save}
                  </span>
                  {saving && (
                    <span className="absolute inset-0 grid place-items-center">
                      <Spinner />
                    </span>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  disabled={saving}
                  onClick={cancel}
                >
                  {COPY.cancel}
                </Button>
              </>
            ) : (
              <Button variant="secondary" size="lg" onClick={beginEdit}>
                {COPY.edit}
              </Button>
            )}
          </div>
        )}
      </div>
      {!guest && (
        <div className={cx("mt-2 sm:min-h-6", error === null && "max-sm:mt-0")}>
          <InlineError
            message={error === null ? null : displayNameErrorOf(error)}
          />
        </div>
      )}
      <Footnote className={guest ? "mt-3" : "mt-3 sm:mt-0"}>
        {guest ? COPY.guestFooter : COPY.footer}
      </Footnote>
    </section>
  );
}
