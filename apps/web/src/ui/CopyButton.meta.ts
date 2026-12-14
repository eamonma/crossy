import type { ComponentMeta } from "@/components/ui/component-meta";

export const copyButtonMeta = {
  component: "CopyButton",
  whenNotToUse: [
    {
      when: "The copy control sits inside a 28px field bar beside the value it copies: the invite link and code rows.",
      why: "CopyButton comes in sm and lg with a link icon. The bar needs the 20px size, the copy icon and a taller hit box.",
      instead:
        'Button size="xs" with its own copied state, as the share popover\'s rows do.',
    },
  ],
  limits: { maxLabelChars: 15 },
  example: `<CopyButton resolve={onCopyShareLink} label="Copy share link" />`,
} satisfies ComponentMeta;
