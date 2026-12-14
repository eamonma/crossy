import type { ComponentMeta } from "@/components/ui/component-meta";

export const dividerMeta = {
  component: "Divider",
  whenNotToUse: [
    {
      when: "The rule is the edge of a container that is already there, or runs vertically: a header's bottom edge, the clue rail's left edge, the line between stat cells.",
      why: "Divider is a full-width horizontal <hr>. An edge needs no extra element, and an <hr> cannot stand upright.",
      instead:
        "border-b or border-l with border-dashed border-border-dashed on the container.",
    },
  ],
  example: `<Divider className="mt-3" />`,
} satisfies ComponentMeta;

export const capsLabelMeta = {
  component: "CapsLabel",
  whenNotToUse: [
    {
      when: "The caption names a form control and nothing wraps it in a <label>.",
      why: "CapsLabel is a <span>. Clicking it focuses nothing and a screen reader does not tie it to the field.",
      instead: "Label with htmlFor, with the CapsLabel inside it.",
    },
    {
      when: "The caps text has to be a button or a flex row itself: a disclosure header, the sidebar's group label.",
      why: "CapsLabel renders only a <span>, so those sites retype its classes by hand today, as do the clue list titles. A retyped copy drifts when the recipe changes.",
      instead:
        "Put a CapsLabel inside the button or row and tint it through className.",
    },
  ],
  example: `<CapsLabel className="text-text-subtle">{card.label}</CapsLabel>`,
} satisfies ComponentMeta;
