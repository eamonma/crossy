import type { ComponentMeta } from "./component-meta";

export const tabsMeta = {
  component: "Tabs",
  whenNotToUse: [
    {
      when: "The choice is a setting, or a filter on one list: the order of the clues.",
      why: "Nothing comes to the front, and an underline says that something did.",
      instead: "Segmented from ./segmented.",
    },
  ],
  example: `<Tabs aria-label={words.tabs}>
  {cell.tabs.map((id) => (
    <Tab key={id} selected={id === cell.on} onClick={() => onFront(id)}>
      {panelTitle(id)}
    </Tab>
  ))}
</Tabs>`,
} satisfies ComponentMeta;
