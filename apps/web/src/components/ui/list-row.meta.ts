import type { ComponentMeta } from "./component-meta";

export const listRowMeta = {
  component: "ListRow",
  whenNotToUse: [
    {
      when: "The line stands alone and does one thing.",
      why: "A row promises more like it, above or under.",
      instead: "Button from ./button.",
    },
    {
      when: "The list is one choice that a form sends.",
      why: "A row goes somewhere or brings something to the front. A choice is a radio button.",
      instead: "ChoiceCard from ./choice-card, or Segmented from ./segmented.",
    },
  ],
  example: `<ListRow aria-current={current || undefined} onClick={onGo}>
  <ListRowTag>{tagOf(entry)}</ListRowTag>
  <ListRowText note={note}>{words}</ListRowText>
  <ListRowEnd>{entry.squares.length}</ListRowEnd>
</ListRow>`,
} satisfies ComponentMeta;
