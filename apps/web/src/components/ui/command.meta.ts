import type { ComponentMeta } from "./component-meta";

export const commandMeta = {
  component: "Command",
  whenNotToUse: [
    {
      when: "A screen needs one more action, a short list of choices or a filtered list of its own: the account menu, a picker on a page.",
      why: "The command menu is the app's one keyboard surface. A second search list on a page competes with it and teaches a second set of keys.",
      instead:
        "DropdownMenu or Popover, and contribute the action to the menu with useCommands from src/commands.",
    },
    {
      when: "A command needs to filter, order or gate its own rows by hand.",
      why: "cmdk owns search, selection and the arrow keys; hand-rolled filtering breaks its ranking and keyboard handling.",
      instead:
        "Data on the command: keywords, a when gate, or a page filter (src/commands/types.ts).",
    },
  ],
  aliases: ["command menu", "command palette", "cmdk", "⌘K"],
  example: `<CommandDialog
  open={open}
  onOpenChange={setOpen}
  title={Copy.command.title}
  description={Copy.command.description}
>
  <Command loop filter={page?.filter ?? byLabel}>
    <CommandInput
      value={search}
      onValueChange={setSearch}
      placeholder={Copy.command.placeholder}
    />
    <CommandList>
      <CommandEmpty>{Copy.command.empty}</CommandEmpty>
      <CommandGroup heading={group.heading}>
        <CommandItem value={c.id} keywords={[c.label]} onSelect={onSelect}>
          {c.label}
          <CommandShortcut>{c.shortcut}</CommandShortcut>
        </CommandItem>
      </CommandGroup>
    </CommandList>
  </Command>
</CommandDialog>`,
} satisfies ComponentMeta;
