import type { ComponentMeta } from "./component-meta";

export const switchMeta = {
  component: "Switch",
  whenNotToUse: [],
  example: `<Switch
  aria-labelledby="skip-filled-label"
  checked={prefs.skipFilledInWord}
  onCheckedChange={(on) => {
    setSkipFilledInWord(on);
    play();
  }}
/>`,
} satisfies ComponentMeta;
