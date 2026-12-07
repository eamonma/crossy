// A copy-to-clipboard button with the app's quiet confirmed state. Live in the Analysis header
// ("Copy share link"); the demo-only completion overlay mounts it too.
import { useEffect, useState } from "react";
import { CheckIcon, Link2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";

/**
 * A copy-to-clipboard button with the app's quiet confirmed state: the label swaps to a check and
 * share.copied for a beat, then reverts. Generalized from the invite-link copy so the analysis
 * header's share link (which first mints the link over REST) reuses the exact same affordance rather
 * than duplicating it. `resolve` returns the text to copy; it may be async (the share-link mint is a
 * POST), and a rejection leaves the button un-confirmed. Concurrent taps are ignored while one is in
 * flight, so a slow mint cannot double-fire.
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
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  async function copy(): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      await navigator.clipboard.writeText(await resolve());
      setCopied(true);
    } catch {
      setCopied(false);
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
      {copied ? <CheckIcon /> : <Link2Icon />}
      {copied ? copiedLabel : label}
    </Button>
  );
}
