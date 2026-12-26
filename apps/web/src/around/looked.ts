// Which rooms this tab has opened with a look round already. A reload, or coming back to a room, is not
// arriving, so it does not play again. A browser that keeps nothing for the page still remembers for as long
// as the page is open.
const here = new Set<string>();
const keyOf = (gameId: string): string => `crossy:looked:${gameId}`;

export function hasLooked(gameId: string): boolean {
  if (here.has(gameId)) return true;
  try {
    return sessionStorage.getItem(keyOf(gameId)) !== null;
  } catch {
    return false;
  }
}

export function setLooked(gameId: string): void {
  here.add(gameId);
  try {
    sessionStorage.setItem(keyOf(gameId), "1");
  } catch {
    // Private windows and full or blocked storage: `here` has it.
  }
}
