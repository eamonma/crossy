import type { ComponentMeta } from "./component-meta";

export const cardMeta = {
  component: "Card",
  whenNotToUse: [],
  // Abridged from the call site: the button row is left out.
  example: `<Card className="enter gap-0 p-6 text-center">
  <h1 className="font-display text-title font-medium">
    {Copy.join.failed.title}
  </h1>
  <p className="mt-2 text-body text-text-muted">{state.message}</p>
</Card>`,
} satisfies ComponentMeta;
