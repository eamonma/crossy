// The sidebar beside a puzzle open in the Studio. Its icons rest there, and opened it stands over the
// puzzle, so the grid does not move for it (styles.css, `data-over`). The keyboard goes with it and
// comes back: a letter typed once it has gone lands where the maker was, never on a button they
// cannot see, and a letter typed while it is there lands in no grid.
import { useEffect, useRef } from "react";
import { useSidebar } from "@/components/ui/sidebar";

const SIDEBAR = '[data-slot="sidebar-container"]';
/** What takes the keyboard when it is pressed. */
const TAKES_FOCUS = "button, a, input, [tabindex]";
/** Menus of the sidebar's are drawn on the body. */
const ELSEWHERE =
  '[role="menu"], [role="dialog"], [data-slot="tooltip-content"]';

export function OverPuzzle() {
  const { open, isMobile, setOpen } = useSidebar();
  const close = useRef(() => {});
  useEffect(() => {
    close.current = () => setOpen(false);
  });

  // A press on the sidebar's bare ground would take the keyboard from the grid and give it to
  // nothing.
  useEffect(() => {
    const sidebar = document.querySelector(SIDEBAR);
    const keep = (e: Event): void => {
      if (e.target instanceof Element && !e.target.closest(TAKES_FOCUS))
        e.preventDefault();
    };
    sidebar?.addEventListener("mousedown", keep);
    return () => sidebar?.removeEventListener("mousedown", keep);
  }, [isMobile]);

  // Not a layout effect: React puts the focus back to where it was over the changes it makes.
  useEffect(() => {
    const sidebar = document.querySelector(SIDEBAR);
    if (!open || isMobile || sidebar === null) return;
    const from = document.activeElement;
    const first =
      sidebar.querySelector<HTMLElement>("[aria-current]") ??
      sidebar.querySelector("button");
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || !(e.target instanceof Element)) return;
      if (!sidebar.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    const onPress = (e: Event): void => {
      if (!(e.target instanceof Element)) return;
      if (sidebar.contains(e.target) || e.target.closest(ELSEWHERE)) return;
      giveBack();
      close.current();
    };
    const giveBack = (): void => {
      const at = document.activeElement;
      if (at !== null && at !== document.body && !sidebar.contains(at)) return;
      if (from instanceof HTMLElement && from.isConnected)
        from.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
      giveBack();
    };
  }, [open, isMobile]);
  return null;
}
