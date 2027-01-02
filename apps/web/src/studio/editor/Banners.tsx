// Lines between the bar and the grid, for as long as they are true: another tab is editing, the
// puzzle is not being saved, it was deleted, two tabs saved it, or the account does not have it.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useStudio } from "../contracts";
import type { PuzzleOnline, SyncStatus } from "../contracts";
import { SignInButton } from "../SignInButton";
import type { OpenedPuzzle } from "../store/openPuzzle";

export function Banners({
  puzzle,
  online,
  onOpenCopy,
  onSaveToAccount,
  clashWays,
}: {
  puzzle: OpenedPuzzle;
  online: PuzzleOnline | undefined;
  onOpenCopy: (id: string) => void;
  /** What can be done about a clash. `settled` puts the line away. */
  clashWays?: ((settled: () => void) => ReactNode) | undefined;
  onSaveToAccount: () => void;
}) {
  const copy = Copy.studio;
  const notice = useSyncExternalStore(
    puzzle.notice.subscribe,
    puzzle.notice.read,
  );
  const save = useStudio(puzzle.store, (state) => state.save);
  const elsewhere = useLasting(notice.elsewhere);
  const [seenCopy, setSeenCopy] = useState<string | null>(null);
  const [seenClashes, setSeenClashes] = useState(0);
  const failed = save.status === "failed" ? save.reason : null;
  const { account } = notice;
  return (
    <div role="status">
      {elsewhere && (
        <Banner
          text={copy.elsewhere.body}
          action={copy.elsewhere.action}
          onAction={puzzle.editHere}
        />
      )}
      {failed === "gone" && (
        <Banner
          tone="problem"
          text={copy.gone.body}
          action={copy.gone.action}
          onAction={() => void puzzle.restore().catch(() => {})}
        />
      )}
      {(failed === "full" || failed === "unavailable") && (
        <Banner
          tone="problem"
          text={
            failed === "full"
              ? copy.storage.full
              : copy.storage.unavailable.title
          }
          action={copy.storage.retry}
          onAction={() => void puzzle.save()}
        />
      )}
      {account !== null && failed === null && (
        <AccountBanner
          status={account.status}
          puzzle={puzzle}
          online={online}
          onSaveToAccount={onSaveToAccount}
        />
      )}
      {account !== null && account.clashes > seenClashes && (
        <Banner
          text={copy.account.clash}
          onDismiss={() => setSeenClashes(account.clashes)}
        >
          {clashWays?.(() => setSeenClashes(account.clashes))}
        </Banner>
      )}
      {notice.copyId !== null && notice.copyId !== seenCopy && (
        <Banner
          text={copy.kept.body}
          action={copy.kept.action}
          onAction={() => onOpenCopy(notice.copyId!)}
          onDismiss={() => setSeenCopy(notice.copyId)}
        />
      )}
    </div>
  );
}

/** Why the account does not have what is on this device, when waiting will not mend it. */
function AccountBanner({
  status,
  puzzle,
  online,
  onSaveToAccount,
}: {
  status: SyncStatus;
  puzzle: OpenedPuzzle;
  online: PuzzleOnline | undefined;
  onSaveToAccount: () => void;
}) {
  const copy = Copy.studio.account;
  switch (status.status) {
    case "saved":
    case "saving":
    case "offline":
      return null;
    case "deleted":
      return (
        <Banner
          tone="problem"
          text={copy.deleted}
          action={Copy.studio.gone.action}
          onAction={() => void puzzle.restore().catch(() => {})}
        />
      );
    case "here":
      return (
        <Banner
          text={copy.outside}
          action={copy.save}
          onAction={onSaveToAccount}
        />
      );
    case "gone":
      return (
        <Banner
          text={copy.gone}
          action={copy.save}
          onAction={onSaveToAccount}
        />
      );
    case "notSignedIn":
      return (
        <Banner tone="problem" text={copy.signIn}>
          {online && <SignInButton online={online} size="default" />}
        </Banner>
      );
    case "tooNew":
      return (
        <Banner
          tone="problem"
          text={copy.newer}
          action={Copy.studio.newer.action}
          onAction={() => window.location.reload()}
        />
      );
    case "refused":
      return status.reason === "tooMany" ? (
        <Banner
          tone="problem"
          text={copy.tooMany}
          action={Copy.studio.storage.retry}
          onAction={() => void puzzle.save()}
        />
      ) : (
        <Banner
          tone="problem"
          text={status.reason === "tooLarge" ? copy.tooLarge : copy.refused}
        />
      );
  }
}

/** True once something has been true for a moment. A puzzle has to ask before it may be edited, and
 * the answer takes a frame or two: a line for that long would only make the grid jump. */
function useLasting(now: boolean): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!now) return setLasting(false);
    const timer = setTimeout(() => setLasting(true), 400);
    return () => clearTimeout(timer);
  }, [now]);
  return now && lasting;
}

function Banner({
  text,
  action,
  onAction,
  onDismiss,
  tone = "plain",
  children,
}: {
  text: string;
  action?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  tone?: "plain" | "problem";
  children?: ReactNode;
}) {
  return (
    <div className="st-banner" data-tone={tone}>
      <span className="min-w-0">{text}</span>
      {action !== undefined && (
        <Button variant="secondary" onClick={onAction}>
          {action}
        </Button>
      )}
      {children}
      {onDismiss !== undefined && (
        <Button variant="ghost" onClick={onDismiss}>
          {Copy.studio.kept.dismiss}
        </Button>
      )}
    </div>
  );
}
