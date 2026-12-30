// One key map a context (design/studio/GRID.md section 9): an ordered list of bindings, and the first
// that answers wins. Pure.

/** The fields of a KeyboardEvent a binding reads. */
export interface KeyInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

export interface Binding<Ctx, Intent> {
  /** A key by its name, pressed without Control, Command or Alt; or a test of the whole event. Shift
   * is for `run` to read. */
  readonly key: string | ((e: KeyInput) => boolean);
  /** Intents, or null when this binding does not apply now and the key passes on. */
  run(ctx: Ctx, e: KeyInput): readonly Intent[] | null;
}

export type KeyMap<Ctx, Intent> = readonly Binding<Ctx, Intent>[];

const answers = (key: Binding<never, never>["key"], e: KeyInput): boolean =>
  typeof key === "string"
    ? key === e.key && !e.ctrlKey && !e.metaKey && !e.altKey
    : key(e);

/** The first answer, or null when the key is the browser's. */
export function runKeys<Ctx, Intent>(
  map: KeyMap<Ctx, Intent>,
  ctx: Ctx,
  e: KeyInput,
): readonly Intent[] | null {
  for (const binding of map) {
    if (!answers(binding.key, e)) continue;
    const intents = binding.run(ctx, e);
    if (intents !== null) return intents;
  }
  return null;
}
