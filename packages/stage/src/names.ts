// The names that an event can say, in the one form they are kept in. A prop's are not here: they are the show's own.
import { LIMITS } from "./limits";

const upper = (letters: string): string =>
  letters.replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32));

const NAMES: readonly RegExp[] = [
  /^(?:letter|square|cell) \d{1,2} \d{1,2}$/,
  /^(?:letters|squares|cells)$/,
  /^(?:letters|squares|cells) in (?:row|column) \d{1,2}$/,
  /^board$/,
];
const ANSWER = /^(letters|cells) of ([A-Za-z]{2,25})$/;

/** Null for what names nobody on any board. */
export function nameOf(said: string): string | null {
  const name = said.trim().replace(/\s+/g, " ");
  const answer = ANSWER.exec(name);
  if (answer !== null) return `${answer[1]!} of ${upper(answer[2]!)}`;
  return NAMES.some((one) => one.test(name)) ? name : null;
}

export const propName = (n: number): string => `prop ${n}`;
export const MOST_NAMES = LIMITS.names;
