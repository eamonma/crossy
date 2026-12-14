import type { ComponentMeta } from "./component-meta";

export const badgeMeta = {
  component: "Badge",
  whenNotToUse: [],
  example: `<Badge variant="neutral" className="shrink-0 capitalize">
  {Copy.rooms.card.role({ role: game.role })}
</Badge>`,
} satisfies ComponentMeta;
