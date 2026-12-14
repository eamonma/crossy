import type { ComponentMeta } from "./component-meta";

export const inputMeta = {
  component: "Input",
  whenNotToUse: [],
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
