// Prototype only (`?demo=titles`). The room's titles as GET /games/{id}/picks carries them
// (PROTOCOL.md section 12, `titles`; design/post-game/ENDGAME.md section 5.9). Declared here, as
// endgame/wire.ts declares the picks, because the web app may not import @crossy/endgame. The
// shipping client will move this into endgame/wire.ts with a reader that drops what it cannot say.

/** One line on the wire: a key under `endgame.title.`, and one typed value an argument. */
export interface TitleLine {
  readonly key: string;
  readonly args: Readonly<Record<string, unknown>>;
}

/** One person's title: a playful name over the counted fact, and the squares it is about. */
export interface WireCredit {
  readonly userId: string;
  readonly kind: string;
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

/** A moment two or more people made together. */
export interface WireShared {
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

/** One line for the whole game, when something earned it. */
export interface WireRoomTitle {
  readonly kind: string;
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

export interface WireTitles {
  readonly credits: readonly WireCredit[];
  readonly shared: readonly WireShared[];
  /** Members at completion with no title: their name and colour, no words. */
  readonly bows: readonly string[];
  readonly room: WireRoomTitle | null;
}
