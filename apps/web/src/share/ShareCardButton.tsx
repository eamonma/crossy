// The Share card button, in the Analysis header and on the completion overlay. It sends the server's picture of the
// solve (sendCard.ts) and says in place what came of it: preparing, copied, not made, or ready for a second press.
import { useEffect, useRef, useState } from "react";
import { CheckIcon, CrossCircledIcon, Share2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  cardFilename,
  fetchCard,
  groundFromTheme,
  handsOf,
  sendCard,
} from "./sendCard";
import type { ShareCardInput } from "./sendCard";

type Said = "rest" | "preparing" | "ready" | "sent" | "copied" | "failed";
/** A picture that is here sooner than this is sent with nothing said. */
const QUIET_MS = 300;
const BEAT_MS = 1600;
const FAILED_MS = 3200;

const WORDS: Readonly<Record<Said, string>> = {
  rest: Copy.share.card.action,
  preparing: Copy.share.card.preparing,
  ready: Copy.share.card.openSheet,
  sent: Copy.share.card.action,
  copied: Copy.share.copied,
  failed: Copy.share.card.notMade,
};

export function ShareCardButton({
  input,
  size = "lg",
}: {
  input: ShareCardInput;
  size?: "sm" | "lg";
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>("rest");
  // The picture of each ground, once asked for. One that could not be had is asked for again.
  const pictures = useRef(new Map<string, Promise<Blob>>());

  useEffect(() => {
    if (said !== "sent" && said !== "copied" && said !== "failed") return;
    const id = window.setTimeout(
      () => setSaid("rest"),
      said === "failed" ? FAILED_MS : BEAT_MS,
    );
    return () => window.clearTimeout(id);
  }, [said]);

  function pictureNow(): Promise<Blob> {
    const ground = groundFromTheme(
      document.documentElement.getAttribute("data-theme"),
    );
    const key = `${input.gameId} ${ground}`;
    const had = pictures.current.get(key);
    if (had !== undefined) return had;
    const picture = fetchCard(input, ground);
    pictures.current.set(key, picture);
    picture.catch(() => pictures.current.delete(key));
    return picture;
  }

  async function run(): Promise<void> {
    if (busy) return;
    setBusy(true);
    const slow = window.setTimeout(() => setSaid("preparing"), QUIET_MS);
    const filename = cardFilename(input.gameId);
    // Nothing may be awaited between the press and this: see sendCard.
    const outcome = await sendCard(
      pictureNow(),
      filename,
      handsOf(filename),
      said === "ready",
    );
    window.clearTimeout(slow);
    setBusy(false);
    setSaid(
      outcome === "shared" || outcome === "downloaded"
        ? "sent"
        : outcome === "canceled"
          ? "rest"
          : outcome,
    );
  }

  return (
    <Button
      variant="secondary"
      size={size}
      onClick={() => void run()}
      disabled={busy}
      aria-live="polite"
    >
      {said === "sent" || said === "copied" ? (
        <CheckIcon />
      ) : said === "failed" ? (
        <CrossCircledIcon />
      ) : (
        <Share2Icon />
      )}
      {WORDS[said]}
    </Button>
  );
}
