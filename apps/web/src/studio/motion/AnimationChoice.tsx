// What the grid shows while autofill works, as a choice to put beside autofill's other options.
import { useId } from "react";
import { Copy } from "@crossy/copy/studio";
import { Label } from "@/components/ui/label";
import { AUTOFILL_ANIMATIONS, usePreferences } from "../contracts";
import type { AutofillAnimation, PreferenceStore } from "../contracts";
import { Select } from "@/components/ui/select";

const words = Copy.studioMotion.animation;

export function AnimationChoice({
  preferences,
}: {
  preferences: PreferenceStore;
}) {
  const { autofillAnimation } = usePreferences(preferences);
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{words.title}</Label>
      <Select
        id={id}
        value={autofillAnimation}
        onChange={(e) =>
          preferences.set({
            autofillAnimation: e.target.value as AutofillAnimation,
          })
        }
      >
        {AUTOFILL_ANIMATIONS.map((value) => (
          <option key={value} value={value}>
            {words[value]}
          </option>
        ))}
      </Select>
    </div>
  );
}
