// Whether a game is over, before its socket says so. `GET /games/{id}` says it (PROTOCOL.md section 12),
// and so does every list a game is pressed in, a moment sooner. The welcome decides wherever they disagree.

import type { Participant } from "@crossy/protocol";

export interface Ending {
  readonly status: "completed" | "abandoned";
  /** The server's time, ISO. */
  readonly at: string;
}
/** How a game stood when it was last spoken of. */
export type Standing = Ending | "ongoing";

/** The two times as an answer has them. Null when it does not say, which is not the same as ongoing. */
export function readEnding(answer: {
  readonly completedAt?: unknown;
  readonly abandonedAt?: unknown;
}): Standing | null {
  const { completedAt, abandonedAt } = answer;
  if (typeof completedAt === "string")
    return { status: "completed", at: completedAt };
  if (typeof abandonedAt === "string")
    return { status: "abandoned", at: abandonedAt };
  return completedAt === null && abandonedAt === null ? "ongoing" : null;
}

/** A person of the first answer, as `GET /games/{id}` lists them. */
export interface Member {
  readonly userId: string;
  readonly role: Participant["role"];
  readonly avatarUrl?: string | null;
  /** Said once the game is over, and not by an older server. */
  readonly displayName?: string;
  readonly color?: string;
}
/** Who is who in a game that is over, as the welcome will say it but for who is here now. Null where the
 * answer leaves out anybody's name or colour: then the welcome is waited for. */
export function peopleSaid(
  members: readonly Member[],
): readonly Participant[] | null {
  const people: Participant[] = [];
  for (const { userId, role, avatarUrl, displayName, color } of members) {
    if (typeof displayName !== "string" || typeof color !== "string")
      return null;
    people.push({
      userId,
      displayName,
      avatarUrl: avatarUrl ?? null,
      color,
      role,
      connected: false,
    });
  }
  return people.length === 0 ? null : people;
}

const said = new Map<string, Standing>();

/** What was last said of a game on this page, or null. */
export const standing = (gameId: string): Standing | null =>
  said.get(gameId) ?? null;

/** Keep what a list's row says. An end is final (INV-4), so nothing said later undoes one. */
export function noteEnding(
  gameId: string,
  row: Parameters<typeof readEnding>[0],
): void {
  const now = readEnding(row);
  const was = said.get(gameId) ?? "ongoing";
  if (now !== null && was === "ongoing") said.set(gameId, now);
}
export const noteOngoing = (gameId: string): void =>
  noteEnding(gameId, { completedAt: null, abandonedAt: null });

/** For a test, which starts knowing nothing. */
export const forgetEndings = (): void => said.clear();
