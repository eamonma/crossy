"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";
import { Copy } from "@crossy/copy/web";

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-sand-a8 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  );
}

/** In the middle of the window, and never taller than it: what is too long scrolls, with the buttons of its
 * DialogFooter and the close button in sight throughout. The scroll-padding brings what is tabbed to out from
 * under them. */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  scrim = "dim",
  onOpenAutoFocus,
  onCloseAutoFocus,
  onFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
  /** dim: the page steps back under a blur. light: a faint wash and no blur, for a small, brief
   * dialog the page should stay present behind (Show on a TV). */
  scrim?: "dim" | "light";
}) {
  // Radix hands focus back only to a Trigger, and most dialogs here open from a chord or a
  // command with none, which drops focus on the body: typing stops reaching the board. So the
  // dialog remembers what had focus as it opened and hands focus back there on close, unless the
  // caller's own onCloseAutoFocus already placed it.
  const opener = React.useRef<HTMLElement | null>(null);
  return (
    <DialogPortal>
      <DialogOverlay
        data-scrim={scrim}
        className={
          scrim === "light"
            ? "bg-sand-a5 supports-backdrop-filter:backdrop-blur-none"
            : undefined
        }
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto overscroll-contain *:shrink-0 scroll-pt-12 has-data-[slot=dialog-footer]:scroll-pb-32 sm:has-data-[slot=dialog-footer]:scroll-pb-20 rounded-xl bg-popover p-4 text-ui text-popover-foreground border border-border shadow-xl duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        onOpenAutoFocus={(e) => {
          // Runs before focus moves in, so the active element is still the opener.
          const active = document.activeElement;
          opener.current =
            active instanceof HTMLElement && active !== document.body
              ? active
              : null;
          onOpenAutoFocus?.(e);
        }}
        onFocus={(e) => {
          onFocus?.(e);
          // Tab from the last control to the first, or back, is Radix's and scrolls nothing. What stands in
          // sight by itself is left alone, and so is what another layer shows over the dialog.
          const to = e.target;
          if (
            e.currentTarget.contains(to) &&
            to.matches(":focus-visible") &&
            to.closest(".sticky") === null
          )
            to.scrollIntoView({ block: "nearest" });
        }}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e);
          const home = opener.current;
          opener.current = null;
          if (e.defaultPrevented || home?.isConnected !== true) return;
          e.preventDefault();
          home.focus({ preventScroll: true });
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          // In the corner while the words scroll under it. It takes no height, nor the gap beside it.
          <div className="sticky top-0 z-10 order-first -mb-4 h-0">
            <div className="absolute -top-2 -right-2 rounded-lg bg-popover">
              <DialogPrimitive.Close data-slot="dialog-close" asChild>
                <Button variant="ghost" size="icon-sm">
                  <XIcon />
                  <span className="sr-only">{Copy.shell.close}</span>
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "sticky -bottom-4 isolate z-10 -mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-popover p-4 before:absolute before:inset-0 before:-z-10 before:rounded-b-xl before:bg-muted/50 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">{Copy.shell.close}</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-sans text-body leading-snug font-semibold",
        className,
      )}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-ui text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
