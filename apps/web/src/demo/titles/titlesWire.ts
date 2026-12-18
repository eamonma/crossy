// Prototype only (`?demo=titles`). The room's titles as GET /games/{id}/picks carries them
// (PROTOCOL.md section 12, `titles`; design/post-game/ENDGAME.md section 5.9). Declared here, as
// endgame/wire.ts declares the picks, because the web app may not import @crossy/endgame. The
// shipping client will move this into endgame/wire.ts with a reader that drops what it cannot say.

/** One line on the wire: a key under `endgame.title.`, and one typed value an argument. */
export interface TitleLine {
  readonly key: string;
  readonly args: Readonly<Record<string, unknown>>;
}

/**
 * One title: its kind's name over the counted fact said aloud, the people it names (none for a
 * moment that is the whole room's), its moment and the squares it lifts.
 */
export interface WireTitle {
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly line: TitleLine;
}

/** Up to five titles in playing order, the rarest last. */
export interface WireTitles {
  readonly reveal: readonly WireTitle[];
}
