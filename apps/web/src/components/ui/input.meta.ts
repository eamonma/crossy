import type { ComponentMeta } from "./component-meta";

export const inputMeta = {
  component: "Input",
  whenNotToUse: [],
  example: `<Input
  id="game-name"
  type="text"
  value={game.name}
  onChange={(e) => game.setName(e.target.value)}
  placeholder={game.chosen?.title ?? ""}
  maxLength={80}
/>`,
} satisfies ComponentMeta;
