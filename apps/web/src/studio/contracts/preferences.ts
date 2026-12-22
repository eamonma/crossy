// What a person chose for the Studio, kept on this device and never in a puzzle (INV-S13).
export interface StudioPreferences {
  /** Show an entry's definition without being asked. */
  readonly showDefinitions: boolean;
  /** Show the row of commands under the top bar on a computer. */
  readonly showToolbar: boolean;
  /** What the grid shows while autofill works. */
  readonly autofillAnimation: AutofillAnimation;
  /** Suggest crude words and let autofill use them. */
  readonly crudeWords: boolean;
}
/** Words the maker decided on for every puzzle, on this device. A puzzle's own are in its document
 * (`autofill.excluded`). */
export interface OwnWords {
  /** Words autofill never uses, sorted. */
  readonly excluded: readonly string[];
  /** Goes up with each change. An autofill run records it. */
  readonly revision: number;
}
export interface OwnWordsStore {
  read(): OwnWords;
  subscribe(listener: () => void): () => void;
  exclude(word: string): void;
  allow(word: string): void;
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
