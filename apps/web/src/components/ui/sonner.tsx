// Toasts, the Quiet way: a content-wide pill at the bottom centre in the system's own roles, for
// feedback that nothing left on screen can carry (the control that caused it is gone). Sonner
// keeps the queue, timers, swipe and the live region; the look and the motion are ours
// (sonner.css). Several stand as a column, never Sonner's collapsed deck, and each kind of message
// has one id, so saying it again updates the toast on screen instead of stacking a twin.
//
// Mounted once at the app root (App.tsx). In a room played by touch the on-screen keys own the
// bottom: Keyboard publishes how far up they reach as --keys-inset (ui/keysInset.ts) and the
// toaster's offset rides above it.
import { useEffect, useId, useRef } from "react";
import { CheckIcon, CrossCircledIcon } from "@radix-ui/react-icons";
import { Toaster as Sonner, toast as sonner } from "sonner";
import type { ReactNode } from "react";
import type { ToasterProps } from "sonner";
import { useTheme } from "@/ui/useTheme";
import { cn } from "@/lib/utils";

export type ToastTone = "neutral" | "success" | "error";

export interface ToastMessage {
  /** One id per kind of message: a repeat updates the toast on screen in place. */
  id: string;
  tone: ToastTone;
  /** A catalog string. */
  message: string;
  /** Drawn in the message's place, by a toast with more to it than a line. */
  body?: ReactNode;
  /** How long it stays, in ms. Defaults by tone: a confirmation is brief, an error stays longer. */
  duration?: number;
  /** One thing to press, which puts the toast away: Undo. Give the toast long enough to be read. */
  action?: { label: string; onPress: () => void };
  /** Something waits on this toast, so its owner says when it goes (`dismissToast`). The action takes the
   * keyboard, since what was pressed has gone and the toaster is the last thing on the page. */
  stands?: {
    /** The page has found the keyboard a place of its own, and the action does not take it. */
    leavesKeyboard?: true;
    /** The pointer or the keyboard came onto the toast, or both have gone. */
    onHold: (held: boolean) => void;
    /** It is gone, by a swipe or by its owner. */
    onAway: () => void;
  };
}

const DURATION: Record<ToastTone, number> = {
  neutral: 3_200,
  success: 2_000,
  error: 4_000,
};

/** `gap` above the on-screen keys, or above the bottom edge (its safe area) where there are none, and
 * above an invitation that stands there until it is pressed (crews/StayingToast.tsx). */
function above(gap: string): string {
  return `calc(max(var(--keys-inset, 0px), env(safe-area-inset-bottom)) + var(--stay-inset, 0px) + ${gap})`;
}
/** A wide room has a place of its own for them (solveLayout/toastsOnTray.ts). */
const foot = `var(--toasts-foot, ${above("var(--spacing-5)")})`;

export function Toaster({ className, ...props }: ToasterProps) {
  const { theme } = useTheme();
  return (
    <Sonner
      theme={theme}
      className={cn("toaster", className)}
      position="bottom-center"
      offset={{ bottom: foot }}
      mobileOffset={{
        bottom: above("var(--spacing-3)"),
        left: "var(--spacing-3)",
        right: "var(--spacing-3)",
      }}
      gap={8}
      visibleToasts={3}
      // A column, not Sonner's deck: content-wide pills peeking behind each other read as debris.
      expand
      toastOptions={{ unstyled: true }}
      {...props}
    />
  );
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === "success")
    return (
      <CheckIcon className="size-4 shrink-0 text-success-text" aria-hidden />
    );
  if (tone === "error")
    return (
      <CrossCircledIcon
        className="size-4 shrink-0 text-danger-text"
        aria-hidden
      />
    );
  return null;
}

function ToastCard({ toast: t }: { toast: ToastMessage }) {
  const held = useRef({ pointer: false, keyboard: false });
  const action = useRef<HTMLButtonElement>(null);
  const message = useId();
  const { stands } = t;
  const takes = stands !== undefined && stands.leavesKeyboard !== true;
  useEffect(() => {
    if (takes) action.current?.focus({ preventScroll: true });
  }, [takes]);
  const hold = (by: "pointer" | "keyboard", on: boolean): void => {
    const was = held.current.pointer || held.current.keyboard;
    held.current[by] = on;
    const is = held.current.pointer || held.current.keyboard;
    if (is !== was) stands?.onHold(is);
  };
  return (
    <div
      className="toast-card"
      data-tone={t.tone}
      data-body={t.body === undefined ? undefined : ""}
      onPointerEnter={() => hold("pointer", true)}
      onPointerLeave={() => hold("pointer", false)}
      // Focus that a mouse led here is not somebody at the keyboard, and would hold the toast for good.
      onFocus={(e) => hold("keyboard", e.target.matches(":focus-visible"))}
      onBlur={() => hold("keyboard", false)}
    >
      <ToneIcon tone={t.tone} />
      {t.body ?? (
        <span id={message} className="min-w-0">
          {t.message}
        </span>
      )}
      {t.action && (
        <button
          ref={action}
          type="button"
          className="toast-action"
          // Two toasts can each have an Undo.
          aria-describedby={message}
          onClick={() => {
            sonner.dismiss(t.id);
            t.action?.onPress();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

/** Show `t`, or update the toast already showing under its id. */
export function toast(t: ToastMessage): void {
  sonner.custom(() => <ToastCard toast={t} />, {
    id: t.id,
    duration: t.stands ? Infinity : (t.duration ?? DURATION[t.tone]),
    ...(t.stands && { onDismiss: t.stands.onAway }),
  });
}

/** Take one toast down. */
export function dismissToast(id: string): void {
  sonner.dismiss(id);
}

/** Take every toast down: a surface that ends (a test, a route) leaves nothing behind. */
export function dismissToasts(): void {
  sonner.dismiss();
}
