// Profile (design/settings/UX.md, "Web: one column"): the avatar, the name in the sans at lead
// size, "Signed in with …" beneath, and an inline Edit. Validation, sanitizing, and the error mapping
// are unchanged (docs/design/name-onboarding.md); the strings are the catalog's. The avatar initial
// follows the draft while editing. A guest sees "Guest", read-only, and the guest footer.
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
  const name = guest ? COPY.guestName : session.displayName;
  const source = editing ? draft : name;
  // A neutral "Y" (you) while a permanent account has no name yet.
  const initial = source.trim().slice(0, 1).toUpperCase() || "Y";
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
              className="text-lead font-medium"
              style={{ height: "2.5rem" }}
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
            <div
              className={
                name === ""
                  ? "truncate font-sans text-lead font-medium text-text-subtle"
                  : "truncate font-sans text-lead font-medium text-text"
              }
            >
              {name === "" ? COPY.addName : name}
            </div>
          )}
          <div className="mt-0.5 text-ui text-text-muted">
            {accountLineOf(session)}
          </div>
        </div>

        {!guest && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {editing ? (
              <>
                <Button
                  variant="inverse"
                  size="lg"
                  disabled={!ready || saving}
                  aria-busy={saving}
                  onClick={() => void save()}
                >
                  {saving && <Spinner />}
                  {COPY.save}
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
      <InlineError
        message={error === null ? null : displayNameErrorOf(error)}
        className="mt-2"
      />
      <Footnote className="mt-3">
        {guest ? COPY.guestFooter : COPY.footer}
      </Footnote>
    </section>
  );
}
