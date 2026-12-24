// Whether an account in no crew has put away what home says a crew is. Kept in this browser for the
// account, so somebody else who signs in here still reads it once. Without storage it is put away for
// as long as the page is open.
const keyOf = (userId: string): string => `crossy:crews-card-closed:${userId}`;

export function emptyClosed(userId: string): boolean {
  try {
    return window.localStorage.getItem(keyOf(userId)) !== null;
  } catch {
    return false;
  }
}

export function closeEmpty(userId: string): void {
  try {
    window.localStorage.setItem(keyOf(userId), "1");
  } catch {
    // Blocked storage costs only the memory.
  }
}
