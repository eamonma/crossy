import type { ComponentMeta } from "./component-meta";

export const selectMeta = {
  component: "Select",
  whenNotToUse: [
    {
      when: "There are up to five choices of a word each and room for them in a row.",
      why: "A menu hides what there is to choose from behind a press.",
      instead: "Segmented from ./segmented.",
    },
  ],
  aliases: ["dropdown", "picker"],
  replaces: ["select"],
  example: `<Select
  id={id}
  value={symmetry}
  onChange={(e) => set({ symmetry: e.target.value as Symmetry })}
>
  {SYMMETRIES.map((s) => (
    <option key={s} value={s}>
      {Copy.studio.symmetry[s]}
    </option>
  ))}
</Select>`,
} satisfies ComponentMeta;
