import type { ComponentMeta } from "./component-meta";

export const badgeMeta = {
  component: "Badge",
  whenNotToUse: [
    {
      when: "Naming the person's own seat on a room card (host, solver, spectator)",
      why: "A seat is a protocol role, not something a person looks for; cards say whose room it is",
      instead: "no badge; the card's faces and age say who and when",
    },
  ],
  example: `<Badge variant="gold">{Copy.puzzles.feature.rebus}</Badge>`,
} satisfies ComponentMeta;
