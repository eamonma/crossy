// What the grid shows while autofill works, as a choice to put beside autofill's other options.
import { Copy } from "@crossy/copy/studio";
import { Segmented } from "../../ui/settings/layout";
import { AUTOFILL_ANIMATIONS, usePreferences } from "../contracts";
import type { PreferenceStore } from "../contracts";

const words = Copy.studioMotion.animation;

export function AnimationChoice({
  preferences,
}: {
  preferences: PreferenceStore;
}) {
  const { autofillAnimation } = usePreferences(preferences);
  return (
    <Segmented
      ariaLabel={words.title}
      value={autofillAnimation}
      options={AUTOFILL_ANIMATIONS.map((value) => ({
        value,
        label: words[value],
      }))}
      onChange={(next) => preferences.set({ autofillAnimation: next })}
      wrap
    />
  );
}
