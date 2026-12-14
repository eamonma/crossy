import type { ComponentMeta } from "./component-meta";

export const inputMeta = {
  component: "Input",
  whenNotToUse: [
    {
      when: "A read-only value shares one bar with its action: the invite link beside its Copy button.",
      why: "Input draws its own border and height. Inside the bar that already frames the pair, it would double the frame.",
      instead: "A bare <input readOnly> inside the .field bar.",
    },
    {
      when: "The input is a hidden file picker opened by another control.",
      why: "It is never seen, so the field styling does nothing.",
      instead: '<input type="file" className="hidden"> with a ref.',
    },
  ],
  example: `<Input
  id="game-name"
  type="text"
  value={name}
  onChange={(e) => {
    setName(e.target.value);
    setNameEdited(e.target.value.trim() !== "");
  }}
  placeholder={Copy.create.name.placeholder}
  maxLength={80}
/>`,
} satisfies ComponentMeta;
