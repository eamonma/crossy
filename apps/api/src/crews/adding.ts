// Asking people from a finished room into a crew that exists (PROTOCOL.md section 12d, "Adding people").
// Who may be asked is what making a crew asks, and nobody else: a room they were all in, solved. With nobody
// named it adds the room's puzzle and nothing else, which is for somebody who solved it.
import { CREW_MAX_CHAIRS } from "@crossy/protocol";
import type { AddPeopleRequest } from "@crossy/protocol";
import type { Db } from "../db/client";
import type { Refusal } from "./errors";
import { coloured, whoCanBeAsked } from "./making";
import type { Written } from "./push";
import {
  addQuestions,
  chairsIn,
  lockCrew,
  lockRoom,
  removedFrom,
} from "./repository";
import { addPuzzle, solvedBy } from "./removing";

/** The questions it wrote, for their phones, when it is done. Who was asked is in the crew's people, and why somebody was not is not said. */
export async function addPeople(
  db: Db,
  crewId: string,
  by: string,
  { fromGameId, people }: AddPeopleRequest,
  now: Date,
): Promise<{ readonly asked: readonly Written[] } | Refusal> {
  return db.transaction(async (tx) => {
    // The room and then the crew, in the order every path takes them.
    const found = await lockRoom(tx, fromGameId);
    await lockCrew(tx, crewId);
    const chairs = await chairsIn(tx, crewId);
    // Before anything about the room, so that somebody outside the crew learns nothing of it.
    if (!chairs.some((c) => c.userId === by && c.joinedAt !== null))
      return { error: "CREW_NOT_FOUND" };
    const able = whoCanBeAsked(found, by, people);
    if ("error" in able) return able;
    if (people.length === 0 && !solvedBy(able.room, by))
      return { error: "NOT_TOGETHER" };

    const removed = await removedFrom(tx, crewId);
    const seated = new Set(chairs.map((chair) => chair.userId));
    const asked = able.people.filter(
      (id) => !removed.has(id) && !seated.has(id),
    );
    if (chairs.length + asked.length > CREW_MAX_CHAIRS)
      return { error: "CREW_FULL" };
    const theirs = coloured(asked, able.room, chairs);
    const questions = await addQuestions(
      tx,
      crewId,
      by,
      fromGameId,
      theirs,
      now,
    );
    await addPuzzle(tx, { ...able.room, id: fromGameId }, crewId, by, now);
    return { asked: questions.map((one) => ({ ...one, kind: "crew" })) };
  });
}
