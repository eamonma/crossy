// A browser could once ask for the old finished room with `?endgame=0`, and kept the answer. Both are gone; this
// takes what was kept out of the browsers that still hold it. Delete it once they have had a few months to come by.
const KEPT = "crossy:endgame-opt-out";

export function forgetOptOut(): void {
  try {
    window.localStorage.removeItem(KEPT);
  } catch {
    // A browser that lets nothing be kept has nothing to forget.
  }
}
