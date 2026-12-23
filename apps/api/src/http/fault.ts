/**
 * What to log of a fault where a body, a row or a statement may hold what nobody may read: its kind, a
 * database's code, and where it was thrown. Never its message, which can quote a body that would not
 * parse or a statement's values (INV-S11).
 */
export function faultForLog(error: unknown): string {
  if (!(error instanceof Error)) return "not an Error";
  const { code } = error as { code?: unknown };
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at .*:\d+:\d+\)?$/.test(line));
  return [`${error.name}${typeof code === "string" ? ` ${code}` : ""}`]
    .concat(frames)
    .join("\n");
}
