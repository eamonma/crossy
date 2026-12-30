// Account (design/settings/UX.md, "Account"): Sign out as a plain row with its consequence, and
// Delete account… as destructive text in its own row at the bottom, never a filled red button.
// Delete opens the existing Dialog with the catalog body; in flight the confirm shows a spinner on
// its unchanged label; a failure closes the dialog and renders inline under the row, retryable.
// The failure never claims "Nothing changed": the API commits the tombstone before the vendor
// call, so a failure can leave a partial deletion that a retry completes.
import { useState } from "react";
import type { ReactNode } from "react";
import { deletingAccounts } from "../../identity";
import type { IdentitySession } from "../../identity";
import { Divider } from "../primitives";
import { hockeyOf } from "../../crews/floor/hockey/keeps";
import { forgetSeen } from "../../crews/latest/seen";
import { deleteAccount, type Bearer } from "../homeData";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Copy } from "@crossy/copy/web";
import { deleteFailureOf, type DeleteFailure } from "./copy";
import { InlineError, Section, SettingRow, Spinner } from "./layout";

const COPY = Copy.settings.account;

export function AccountSection({
  session,
  signIn,
  apiBase,
  bearer,
  onSignOut,
  onDeleted,
}: {
  session: IdentitySession;
  /** The ways to sign in, for a guest. */
  signIn?: ReactNode;
  apiBase: string;
  bearer: Bearer;
  onSignOut: () => void;
  onDeleted: () => Promise<void>;
}) {
  const guest = session.isAnonymous;
  return (
    <Section
      id="account"
      title={COPY.title}
      intro={guest ? COPY.guestExplanation : undefined}
    >
      {guest && (
        <>
          <div className="max-w-sm pt-2 pb-3">{signIn}</div>
          <Divider />
        </>
      )}
      <SettingRow
        label={Copy.common.signOut}
        description={guest ? COPY.signOutGuestFooter : COPY.signOutFooter}
        control={
          <Button variant="secondary" size="lg" onClick={onSignOut}>
            {Copy.common.signOut}
          </Button>
        }
      />
      <Divider />
      <DeleteRow
        userId={session.userId}
        apiBase={apiBase}
        bearer={bearer}
        onDeleted={onDeleted}
      />
    </Section>
  );
}

function DeleteRow({
  userId,
  apiBase,
  bearer,
  onDeleted,
}: {
  userId: string;
  apiBase: string;
  bearer: Bearer;
  onDeleted: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DeleteFailure | null>(null);

  async function confirmDelete(): Promise<void> {
    setBusy(true);
    setError(null);
    // Whatever sends this account's data by itself stops before the request goes.
    deletingAccounts.mark(userId);
    const result = await deleteAccount(apiBase, bearer);
    if (!result.ok && result.reason === "unauthorized")
      deletingAccounts.unmark(userId);
    if (result.ok) {
      hockeyOf(userId).forget();
      forgetSeen(userId);
      await onDeleted();
      return;
    }
    setBusy(false);
    // Close the dialog so the inline line is visible: the overlay would hide the row.
    setOpen(false);
    setError(result.reason);
  }

  return (
    <div className="py-4">
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="-mx-1 rounded-3 px-1 text-body font-medium text-danger-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        {COPY.delete}
      </button>
      <InlineError
        message={error === null ? null : deleteFailureOf(error)}
        className="mt-2"
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{COPY.deleteConfirm.title}</DialogTitle>
            <DialogDescription>{COPY.deleteConfirm.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              size="lg"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {COPY.deleteConfirm.cancel}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              disabled={busy}
              aria-busy={busy}
              onClick={() => void confirmDelete()}
            >
              {busy && <Spinner />}
              {COPY.deleteConfirm.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
