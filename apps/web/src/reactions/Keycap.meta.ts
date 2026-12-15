import type { ComponentMeta } from "@/components/ui/component-meta";

export const keycapMeta = {
  component: "Keycap",
  whenNotToUse: [
    {
      when: "A shortcut hint at the end of a row inside the command menu or a dropdown menu: ⌘B beside Hide sidebar.",
      why: "A row's hint is quiet text in the row's own register; a chip per key turns a menu into a keyboard diagram.",
      instead: "CommandShortcut or DropdownMenuShortcut.",
    },
  ],
  // Size sm: one key (`/`, a reaction's direct key) or one chord as hotkey.ts's shortcutLabel
  // writes it (⌘K, Ctrl+K: the sidebar's command menu entry). Size md: a key's printed name in the
  // keyboard shortcuts list, Backspace the longest.
  limits: { maxLabelChars: 9 },
  example: `<Keycap>/</Keycap>`,
} satisfies ComponentMeta;
