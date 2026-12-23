// Comparing times and ids for the crews rules. Times are ISO 8601 UTC from more than one service, with
// and without milliseconds, so they are compared as times and never as text. Ids are compared by code
// unit, which for ids is ASCII byte order (INV-1).

/** An ISO 8601 UTC time as epoch milliseconds. */
export function at(iso: string): number {
  return Date.parse(iso);
}

/** Whether a stored time is set. A field left out is one that never happened. */
export function isSet(iso: string | null | undefined): iso is string {
  return iso !== null && iso !== undefined;
}

export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
