import type { ComponentMeta } from "@/components/ui/component-meta";

export const copyButtonMeta = {
  component: "CopyButton",
  whenNotToUse: [],
  example: `<CopyButton resolve={onCopyShareLink} label="Copy share link" />`,
} satisfies ComponentMeta;
