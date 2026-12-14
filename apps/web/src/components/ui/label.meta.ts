import type { ComponentMeta } from "./component-meta";

export const labelMeta = {
  component: "Label",
  whenNotToUse: [
    {
      when: "The text is an eyebrow or a section caption and names no form control.",
      why: "Label renders a <label>, which promises a control to focus.",
      instead: "CapsLabel from ui/primitives.tsx.",
    },
  ],
  example: `<Label htmlFor="game-name" className="w-fit">
  <CapsLabel>{Copy.create.name.label}</CapsLabel>
</Label>`,
} satisfies ComponentMeta;
