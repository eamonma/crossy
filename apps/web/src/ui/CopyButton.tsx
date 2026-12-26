// A copy-to-clipboard button with the app's quiet confirmed state. Live in the Analysis header
// ("Copy share link"); the demo-only completion overlay mounts it too.
import { useEffect, useState } from "react";
import { CheckIcon, CrossCircledIcon, Link2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { writeClipboard } from "../lib/clipboard";

/**
 * A copy-to-clipboard button with the app's quiet confirmed state: the label swaps to a check and
 * share.copied for a beat, then reverts. Generalized from the invite-link copy so the analysis
 * header's share link (which first mints the link over REST) reuses the exact same affordance rather
 * than duplicating it. `resolve` returns the text to copy; it may be async (the share-link mint is a
 * POST). A failed copy (a refused clipboard, a failed mint) swaps the label to share.copyFailed for the
 * same beat: the button is still under the pointer, so it answers in place, never in a toast.
 * Concurrent taps are ignored while one is in flight, so a slow mint cannot double-fire.
 */
export function CopyButton({
  resolve,
  label,
  copiedLabel = Copy.share.copied,
  variant = "secondary",
  size = "lg",
}: {
  resolve: () => Promise<string> | string;
  label: string;
  copiedLabel?: string;
  variant?: "secondary" | "default";
  size?: "sm" | "lg";
}) {
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (outcome === null) return;
    const id = window.setTimeout(() => setOutcome(null), 1600);
    return () => window.clearTimeout(id);
  }, [outcome]);

  async function copy(): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      // Nothing may come between the press and this: see writeClipboard.
      await writeClipboard(resolve());
      setOutcome("copied");
    } catch {
      setOutcome("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant={variant}
      size={size}
      disabled={busy}
      onClick={() => void copy()}
    >
      {outcome === "copied" ? (
        <CheckIcon />
      ) : outcome === "failed" ? (
        <CrossCircledIcon />
      ) : (
        <Link2Icon />
      )}
      {outcome === "copied"
        ? copiedLabel
        : outcome === "failed"
          ? Copy.share.copyFailed
          : label}
    </Button>
  );
}
