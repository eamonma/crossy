import type { ComponentMeta } from "./component-meta";

export const choiceCardMeta = {
  component: "ChoiceCard",
  whenNotToUse: [
    {
      when: "A word is enough for each choice.",
      why: "Cards take a screen where a row would do.",
      instead: "Segmented from ./segmented.",
    },
  ],
  example: `<fieldset className="grid grid-cols-2 gap-2">
  <legend className="sr-only">{words.export.kind}</legend>
  {KINDS.map((kind) => (
    <ChoiceCard
      key={kind}
      name={id}
      checked={kind === chosen}
      onChange={() => choose(kind)}
      says={words.export[kind].says}
    >
      {words.export[kind].name}
    </ChoiceCard>
  ))}
</fieldset>`,
} satisfies ComponentMeta;
