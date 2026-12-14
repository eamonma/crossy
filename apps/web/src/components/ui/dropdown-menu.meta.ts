import type { ComponentMeta } from "./component-meta";

export const dropdownMenuMeta = {
  component: "DropdownMenu",
  whenNotToUse: [],
  example: `<DropdownMenu>
  <DropdownMenuTrigger asChild>
    <Button variant="ghost" size="icon-sm" aria-label={Copy.shell.account.title}>
      <HamburgerMenuIcon />
    </Button>
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" className="w-52">
    <AccountMenu onSignOut={onSignOut} onSettings={onSettings} />
  </DropdownMenuContent>
</DropdownMenu>`,
} satisfies ComponentMeta;
