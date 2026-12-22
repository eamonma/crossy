// Lines between the bar and the grid, for as long as they are true: another tab is editing, the
// puzzle is not being saved, it was deleted, or two tabs saved it.
import { useState, useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useStudio } from "../contracts";
import type { OpenedPuzzle } from "../store/openPuzzle";

export function Banners({
  puzzle,
  onOpenCopy,
}: {
  puzzle: OpenedPuzzle;
  onOpenCopy: (id: string) => void;
}) {
  const copy = Copy.studio;
  const notice = useSyncExternalStore(
    puzzle.notice.subscribe,
    puzzle.notice.read,
  );
  const save = useStudio(puzzle.store, (state) => state.save);
  const [seenCopy, setSeenCopy] = useState<string | null>(null);
  const failed = save.status === "failed" ? save.reason : null;
  return (
    <div role="status">
      {notice.elsewhere && (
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

function Banner({
  text,
  action,
  onAction,
  onDismiss,
  tone = "plain",
}: {
  text: string;
  action: string;
  onAction: () => void;
  onDismiss?: () => void;
  tone?: "plain" | "problem";
}) {
  return (
    <div className="st-banner" data-tone={tone}>
      <span className="min-w-0">{text}</span>
      <Button variant="secondary" onClick={onAction}>
        {action}
      </Button>
      {onDismiss !== undefined && (
        <Button variant="ghost" onClick={onDismiss}>
          {Copy.studio.kept.dismiss}
        </Button>
      )}
    </div>
  );
}
