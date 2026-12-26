import type { ComponentMeta } from "./component-meta";

export const sidebarMeta = {
  component: "Sidebar",
  whenNotToUse: [],
  // Abridged from the call site: one menu item, comments and the footer card left out.
  example: `<Sidebar collapsible="icon">
  <SidebarHeader className="gap-3 px-2 py-3">
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip={Copy.shell.nav.puzzles}
          onClick={() => go(puzzlesHref(params))}
          isActive={route.kind === "puzzles"}
          aria-current={route.kind === "puzzles" ? "page" : undefined}
          variant="muted"
        >
          <SquareIcon name="puzzles" />
          <span>{Copy.shell.nav.puzzles}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  </SidebarHeader>
  <SidebarContent>
    <SidebarGroup className="sidebar-dissolve w-(--sidebar-width) p-2 group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0">
      <SidebarGroupContent>{recents}</SidebarGroupContent>
    </SidebarGroup>
  </SidebarContent>
  <SidebarFooter className="overflow-hidden px-2 py-3">
    {userCard}
  </SidebarFooter>
</Sidebar>`,
} satisfies ComponentMeta;
