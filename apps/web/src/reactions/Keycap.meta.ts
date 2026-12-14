import type { ComponentMeta } from "@/components/ui/component-meta";

export const keycapMeta = {
  component: "Keycap",
  whenNotToUse: [],
  limits: { maxLabelChars: 1 },
  example: `<Keycap>/</Keycap>`,
} satisfies ComponentMeta;
