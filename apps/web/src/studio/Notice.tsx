// A line at the foot of the Studio after something a person may want back, a puzzle deleted or a
// panel closed, or a change that did not go in. It waits longer than a toast, holds still while it is pointed at or focused, and
// carries its Undo or another way on.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";

export interface NoticeMessage {
  readonly text: string;
  readonly undo?: () => void;
  /** Another way on, such as Unlock. */
  readonly action?: { readonly label: string; readonly run: () => void };
}
const STAYS_MS = 8000;

export function Notice({
  message,
  onDone,
}: {
  message: NoticeMessage | null;
  onDone: () => void;
}) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (message === null || held) return;
    const timer = setTimeout(onDone, STAYS_MS);
    return () => clearTimeout(timer);
  }, [message, held, onDone]);
  const button =
    message?.action ??
    (message?.undo === undefined
      ? null
      : { label: Copy.studio.actions.undo, run: message.undo });
  return (
    // The region is always there, so a screen reader hears what arrives in it.
    <div className="st-notice" role="status">
      {message !== null && (
        <div
          className="st-notice-card"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span className="min-w-0">{message.text}</span>
          {button !== null && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                button.run();
                setHeld(false);
                onDone();
              }}
            >
              {button.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
