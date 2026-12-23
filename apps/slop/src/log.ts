// Everything the maker logs goes through here (INV-S11): an event's name with ids, a step, a code and times
// as its facts. No words, title, answer or clue, and never an error's own message, which can quote one.

export function note(
  event: string,
  facts: Readonly<Record<string, string | number>> = {},
): void {
  console.log(
    ["slop", event, ...Object.entries(facts).map((f) => f.join("="))].join(" "),
  );
}

/** A code as a database, a socket or an API gives one. Anything longer or looser is not said. */
export const codeIn = (value: unknown): string | null =>
  typeof value === "string" && /^[A-Za-z0-9_]{1,40}$/.test(value)
    ? value
    : null;

/** A fault's kind, its code and where it was thrown. */
export function faultOf(error: unknown): string {
  if (!(error instanceof Error)) return "not an Error";
  const code = codeIn((error as { code?: unknown }).code);
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at .*:\d+:\d+\)?$/.test(line));
  return [`${error.name}${code === null ? "" : ` ${code}`}`]
    .concat(frames)
    .join("\n");
}

export const fault = (what: string, error: unknown): void =>
  console.error(`slop fault in=${what} ${faultOf(error)}`);
