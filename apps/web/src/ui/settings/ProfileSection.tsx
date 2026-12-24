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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar size="lg" className="size-[3.5rem]" aria-hidden>
          {session.avatarUrl !== null && (
            <AvatarImage src={session.avatarUrl} alt="" />
          )}
          <AvatarFallback className="bg-gold-4 text-title font-medium text-gold-11">
            {initial}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-[8rem] flex-1">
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
            <div className="flex h-7 items-center">
              <span
                className={
                  name === ""
                    ? "truncate font-sans text-lead font-medium text-text-subtle"
                    : "truncate font-sans text-lead font-medium text-text"
                }
              >
                {name === "" ? COPY.addName : name}
              </span>
            </div>
          )}
          <div className="mt-0.5 text-ui text-text-muted">
            {accountLineOf(session)}
          </div>
        </div>

        {!guest && (
          // Size the slot for Save and Cancel before editing so the row wraps at the same width.
          <div className="ml-auto flex w-40 shrink-0 items-center justify-end gap-1.5">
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
        <div className="mt-2 min-h-6">
          <InlineError
            message={error === null ? null : displayNameErrorOf(error)}
          />
        </div>
      )}
      <Footnote className={guest ? "mt-3" : "mt-0"}>
        {guest ? COPY.guestFooter : COPY.footer}
      </Footnote>
    </section>
  );
}
