// The page where a puzzle is asked for has no ask yet, so what its poster promises is dealt with an id made
// for the visit. The id is kept for the tab: a reload, or a look at another page and back, shows the same
// poster, and the next tab may bring another.
const KEY = "crossy-slop-visit";
let visit: string | null = null;

export function visitId(): string {
  try {
    visit = sessionStorage.getItem(KEY) ?? visit;
  } catch {
    // Blocked storage: the id lasts as long as the page.
  }
  if (visit === null) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    visit = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  try {
    sessionStorage.setItem(KEY, visit);
  } catch {
    // As above.
  }
  return visit;
}
