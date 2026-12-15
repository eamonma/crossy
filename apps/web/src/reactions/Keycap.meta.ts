import type { ComponentMeta } from "@/components/ui/component-meta";

export const keycapMeta = {
  component: "Keycap",
  whenNotToUse: [],
  // One key (`/`, a reaction's direct key) or one chord as hotkey.ts's shortcutLabel writes
  // it: ⌘K on a Mac, Ctrl+K elsewhere, the sidebar's command menu entry.
  limits: { maxLabelChars: 6 },
  example: `<Keycap>/</Keycap>`,
} satisfies ComponentMeta;
