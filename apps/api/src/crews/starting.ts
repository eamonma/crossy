// Starting a puzzle for a crew (PROTOCOL.md section 12d, "Starting a puzzle"). The game, its host's seat
// and the invitations are one transaction. Who was asked is in no answer: a number would say who is
// muted.
import {
  afterCrewAct,
  askOnStart,
  heldByEarlierQuestion,
} from "@crossy/protocol";
import type { AskedPerson } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import { addGameWithHost } from "../games/create";
import type { CreatedGame, NewGame } from "../games/create";
import type { RateLimitResult } from "../http/rate-limit";
import type { Refusal } from "./errors";
import {
  addInvitations,
  askedSince,
  openQuestions,
  questionsLately,
} from "./invitation-rows";
import { DAY_MS, untilADayAfter } from "./making";
import type { Written } from "./push";
import {
  chairsIn,
  lockCrew,
  sameStart,
  setSwitch,
  slotsOf,
  startsOf,
  switchesOf,
} from "./repository";
import { startCounting } from "./rooms";

/** The same start again within this is the first one pressed twice. */
const PRESSED_TWICE_MS = 60_000;
const STARTS_A_DAY = 20;

export interface Started {
  readonly game: CreatedGame;
  readonly isNew: boolean;
  /** What was written, for their phones. Never in an answer: a count would say who is muted. */
  readonly asked: readonly Written[];
}

/** `spend` counts one start against the person's hour. A repeat of one does not spend another. */
export async function startForCrew(
  db: Db,
  game: Omit<NewGame, "crew">,
  crewId: string,
  now: Date,
  spend: () => RateLimitResult,
): Promise<Started | Refusal> {
  const before = (ms: number): Date => new Date(now.getTime() - ms);
  return db.transaction(async (tx): Promise<Started | Refusal> => {
    await lockCrew(tx, crewId);
    const chairs = await chairsIn(tx, crewId);
    const host = game.createdBy;
    if (!chairs.some((c) => c.userId === host && c.joinedAt !== null))
      return { error: "CREW_NOT_FOUND" };

    const first = await sameStart(
      tx,
      crewId,
      host,
      game.puzzleId,
      before(PRESSED_TWICE_MS),
    );
    if (first !== null) return { game: first, isNew: false, asked: [] };

    const today = await startsOf(tx, crewId, before(DAY_MS), STARTS_A_DAY);
    if (today.length === STARTS_A_DAY)
      return {
        error: "RATE_LIMITED",
        retryAfterSec: untilADayAfter(today[STARTS_A_DAY - 1]!, now),
      };
    const hour = spend();
    if (!hour.ok)
      return { error: "RATE_LIMITED", retryAfterSec: hour.retryAfterSec };

    const created = await addGameWithHost(tx, {
      ...game,
      crew: { crewId, slots: slotsOf(chairs), startedAt: now },
    });
    await startCounting(tx, crewId, host, now);
    const asked = await addInvitations(
      tx,
      { crewId, gameId: created.gameId, askedBy: host },
      await whoIsAsked(tx, crewId, host, now),
      now,
    );
    return {
      game: created,
      isNew: true,
      asked: asked.map((one) => ({ ...one, kind: "puzzle" })),
    };
  });
}

/** Each other person with a chair, by `askOnStart`, pinned by vectors/crews/quiet.json. */
async function whoIsAsked(
  tx: DbTx,
  crewId: string,
  host: string,
  now: Date,
): Promise<readonly { userId: string; fromGameId: string | null }[]> {
  const inside = (await switchesOf(tx, crewId)).filter(
    (person) => person.userId !== host,
  );
  const questions = await openQuestions(tx, crewId);
  const past = await askedSince(tx, crewId, [
    ...inside.map((p) => ({ userId: p.userId, since: p.countingFrom })),
    ...questions.map((q) => ({ userId: q.userId, since: q.askedAt })),
  ]);
  const time = now.toISOString();
  const ask = (userId: string, person: AskedPerson) =>
    askOnStart(person, past.get(userId)!, time);
  const asked: { userId: string; fromGameId: string | null }[] = [];

  for (const { userId, ...person } of inside) {
    const said = ask(userId, { in: true, ...person });
    if (said.goesQuiet)
      await setSwitch(
        tx,
        crewId,
        userId,
        afterCrewAct(person, "goQuiet", time).person,
      );
    if (said.ask) asked.push({ userId, fromGameId: null });
  }
  const lately = await questionsLately(
    tx,
    questions.map((q) => q.userId),
    now,
  );
  for (const question of questions) {
    const theirs = lately.filter((q) => q.userId === question.userId);
    const said = ask(question.userId, {
      in: false,
      askedAt: question.askedAt,
      passedAt: question.passedAt ?? null,
      held: heldByEarlierQuestion(question, theirs, time),
    });
    if (said.ask)
      asked.push({
        userId: question.userId,
        fromGameId: question.fromGameId,
      });
  }
  return asked;
}
