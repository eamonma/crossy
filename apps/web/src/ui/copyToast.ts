// The command menu's copies answer in a toast: the row that caused the copy closed with the
// menu, so nothing else on screen can say it worked, or that the browser refused the clipboard.
// Controls that stay under the pointer answer on themselves instead (CopyButton).
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";

/**
 * What a copy row put on the clipboard. A solved room's row is just "link": it passes on the
 * solve's share link, or the invite link if that could not be made, so its toast names neither.
 */
export type CopiedWhat = "inviteLink" | "inviteCode" | "link";

const COPIED: Record<CopiedWhat, string> = {
  inviteLink: Copy.room.share.linkCopied,
  inviteCode: Copy.room.share.codeCopied,
  link: Copy.share.link.copied,
};

/** Copy `value` and say how it went. One toast id per kind, so a repeat updates in place. */
export async function copyWithToast(
  value: string,
  what: CopiedWhat,
): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    toast({
      id: "clipboard-refused",
      tone: "error",
      message: Copy.common.errors.clipboard,
    });
    return;
  }
  toast({ id: `copied-${what}`, tone: "success", message: COPIED[what] });
}
