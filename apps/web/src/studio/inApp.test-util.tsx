// For tests and labs: what the app puts around the Studio (ui/AppShell.tsx), as far as the Studio leans
// on it. The app has the sidebar, the page's one <main>, the command menu and the toasts.
import type { ReactNode } from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { CommandMenu } from "../commands/CommandMenu";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";

export const InApp = ({ children }: { children: ReactNode }) => (
  <ThemeProvider>
    <NavPrefsProvider>
      <CommandMenuProvider>
        <SidebarProvider>
          <main>{children}</main>
          <CommandMenu />
        </SidebarProvider>
      </CommandMenuProvider>
      <Toaster />
    </NavPrefsProvider>
  </ThemeProvider>
);
