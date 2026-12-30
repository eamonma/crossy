// What a person chose for the Studio, kept on this device and never in a puzzle (INV-S13).
import type { WordChoices } from "@crossy/studio-desk";

export type {
  IgnoredWarnings,
  OwnWords,
  OwnWordsStore,
} from "@crossy/studio-desk";

export interface StudioPreferences extends WordChoices {
  /** Show an entry's definition without being asked. */
  readonly showDefinitions: boolean;
  /** Show the row of commands under the top bar on a computer. */
  readonly showToolbar: boolean;
  /** What the grid shows while autofill works. */
  readonly autofillAnimation: AutofillAnimation;
}
export const AUTOFILL_ANIMATIONS = ["letters", "heatMap", "none"] as const;
export type AutofillAnimation = (typeof AUTOFILL_ANIMATIONS)[number];
export const DEFAULT_PREFERENCES: StudioPreferences = {
  showDefinitions: true,
  showToolbar: true,
  autofillAnimation: "letters",
  crudeWords: false,
};
export interface PreferenceStore {
  read(): StudioPreferences;
  subscribe(listener: () => void): () => void;
  set(change: Partial<StudioPreferences>): void;
}
