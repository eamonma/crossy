import type { ComponentMeta } from "./component-meta";

export const segmentedMeta = {
  component: "Segmented",
  whenNotToUse: [
    {
      when: "The choices are views of one place, each with its own panel: Fill and Clues.",
      why: "A raised option reads as a setting. What is chosen there is where you are.",
      instead: "Tabs from ./tabs.",
    },
    {
      when: "There are more than five choices, or their names are sentences.",
      why: "The track runs off a narrow panel.",
      instead: "Select from ./select.",
    },
    {
      when: "Each choice needs a picture or a line of its own.",
      why: "An option has room for a word.",
      instead: "ChoiceCard from ./choice-card.",
    },
  ],
  limits: { maxLabelChars: 20 },
  example: `<Segmented<ThemePreference>
  ariaLabel={COPY.title}
  value={preference}
  options={[
    { value: "system", label: COPY.system, title: COPY.systemTip },
    { value: "light", label: COPY.light },
    { value: "dark", label: COPY.dark },
  ]}
  onChange={setPreference}
/>`,
} satisfies ComponentMeta;
