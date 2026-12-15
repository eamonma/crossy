// The keyboard shortcuts dialog: the catalog's list over whatever page is open. ⌘/ on a Mac,
// Ctrl+/ elsewhere, toggles it from anywhere, taken in the capture phase like ⌘K so the board
// never sees the `/` and never opens the reaction ring. The command menu's Show keyboard
// shortcuts row opens it too. The reactions row links to Settings and closes the dialog.
import { useEffect, useMemo, useRef } from "react";
import { Copy } from "@crossy/copy/web";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SHELL_CHORDS, isMacPlatform, matchesChord } from "./chords";
import { ShortcutList } from "./ShortcutList";

export function ShortcutsDialog({
  open,
  onOpenChange,
  onLink,
  hrefFor = (section) => `/settings#${section}`,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A row's Settings link was chosen: go there. The dialog closes itself. */
  onLink: (section: string) => void;
  hrefFor?: (section: string) => string;
}) {
  const mac = useMemo(
    () =>
      typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent),
    [],
  );
  const live = useRef({ open, onOpenChange });
  live.current = { open, onOpenChange };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!matchesChord(e, SHELL_CHORDS.shortcuts, mac)) return;
      e.preventDefault();
      e.stopPropagation();
      live.current.onOpenChange(!live.current.open);
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [mac]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{Copy.keyboard.title}</DialogTitle>
          <DialogDescription className="sr-only">
            {Copy.keyboard.description}
          </DialogDescription>
        </DialogHeader>
        {/* The list scrolls inside the dialog on a short window; the title stays put. */}
        <div
          className="-mr-2 overflow-y-auto pr-2"
          style={{ maxHeight: "70dvh" }}
        >
          <ShortcutList
            mac={mac}
            hrefFor={hrefFor}
            onLink={(section) => {
              onOpenChange(false);
              onLink(section);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
