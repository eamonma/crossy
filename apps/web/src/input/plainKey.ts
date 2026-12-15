// The board's gate: it takes only plain keys. A chord with Command, Control or Option belongs to
// the browser or the shell (⌘K, ⌘B, ⌘/), so `/` under ⌘ never opens the reaction ring and K under
// ⌘ never types a letter.

interface Modifiers {
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
}

/** True when no modifier but Shift is held. */
export function isPlainKey(e: Modifiers): boolean {
  return !e.metaKey && !e.ctrlKey && !e.altKey;
}
