import type { ComponentMeta } from "./component-meta";

export const textareaMeta = {
  component: "Textarea",
  whenNotToUse: [
    {
      when: "What is typed is one line: a title, a name.",
      why: "Enter makes a second line where a person expects it to finish.",
      instead: "Input from ./input.",
    },
  ],
  example: `<Textarea
  id={id}
  rows={3}
  value={typed.notes}
  onChange={(e) => set({ notes: e.target.value })}
/>`,
} satisfies ComponentMeta;
