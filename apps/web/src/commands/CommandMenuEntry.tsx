// The sidebar's way into the command menu, one row with the rail's primary actions. It makes
// the same call the chord does (useCommandMenu's openMenu), so it opens the same menu with the
// same rows, a room's first, and hands itself over as the place focus returns to: a click does
// not focus a button in Safari, so "whatever had focus" would be wrong here.
//
// The chord shows at the row's trailing edge as a keycap, read from the platform (⌘K on a Mac,
// Ctrl+K elsewhere), never typed. Where there is no keyboard to press it on (a touch screen,
// `hover: none`) the keycap goes, since a shortcut nobody can press is noise. At rail width the
// row is its icon; the tooltip carries the label and the chord.
import { useMemo } from "react";
import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Keycap } from "../reactions/Keycap";
import { useCommandMenu } from "./CommandMenuProvider";
import { SHELL_CHORDS, ariaKeyShortcuts } from "../shortcuts/chords";
import { isMacPlatform, shortcutLabel } from "./hotkey";

export function CommandMenuEntry() {
  const { openMenu } = useCommandMenu();
  const { isMobile, setOpenMobile } = useSidebar();
  const mac = useMemo(
    () =>
      typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent),
    [],
  );
  const chord = shortcutLabel(SHELL_CHORDS.commandMenu, mac);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        variant="muted"
        tooltip={{
          children: (
            <>
              <span>{Copy.shell.nav.search}</span>
              <span className="font-mono opacity-60">{chord}</span>
            </>
          ),
        }}
        aria-keyshortcuts={ariaKeyShortcuts(SHELL_CHORDS.commandMenu, mac)}
        onClick={(e) => {
          if (isMobile) {
            // On a phone the sidebar is a sheet: it steps aside, so the menu is the one
            // surface up and a chosen place is not left behind a stale sheet.
            setOpenMobile(false);
            openMenu(null);
          } else openMenu(e.currentTarget);
        }}
      >
        <MagnifyingGlassIcon className="sidebar-glide group-data-[collapsible=icon]:translate-x-1" />
        {/* The label and keycap hold the open rail's width, so as the rail narrows the
            button clips them from the right on the same clock as every other row's label,
            rather than the keycap fading on its own. Width: the rail less the header's
            12px sides, the button's 8px sides, the 16px icon and the 8px gap. */}
        <span className="flex w-[calc(var(--sidebar-width)-64px)] shrink-0 items-center justify-between gap-2">
          <span className="min-w-0 truncate">{Copy.shell.nav.search}</span>
          <Keycap className="[@media(hover:none)]:hidden">{chord}</Keycap>
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
