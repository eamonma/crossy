/**
 * What a room is called: its own name, else its puzzle's title, as its lobby card reads. Null when
 * neither has one, and the caller says the grid's size (ui/roomLines.ts `roomTitle`).
 */
export function roomName(
  name: string | null | undefined,
  puzzleTitle: string | null | undefined,
): string | null {
  return name?.trim() || puzzleTitle?.trim() || null;
}
