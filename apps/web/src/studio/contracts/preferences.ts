// What a person chose for the Studio, kept on this device and never in a puzzle (INV-S13).
export interface StudioPreferences {
  /** Show an entry's definition without being asked. */
  readonly showDefinitions: boolean;
  /** Show the row of commands under the top bar on a computer. */
  readonly showToolbar: boolean;
}
export const DEFAULT_PREFERENCES: StudioPreferences = {
  showDefinitions: true,
  showToolbar: true,
};
export interface PreferenceStore {
  read(): StudioPreferences;
  subscribe(listener: () => void): () => void;
  set(change: Partial<StudioPreferences>): void;
}
