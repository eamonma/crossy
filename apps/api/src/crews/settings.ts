// What someone in a crew changes about it: its name, its link, and their own switch (PROTOCOL.md section
// 12d). The switch is private to its person. The rules for it are `afterCrewAct`, pinned by
// vectors/crews/quiet.json.
import { afterCrewAct } from "@crossy/protocol";
import type { CrewAct } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";
import type { Refusal } from "./errors";
import { readName } from "./names";
import {
  lockCrew,
  replaceLink,
  setName,
  setRemovalTold,
  setSwitch,
  switchOf,
  wasRemoved,
} from "./repository";

const NOT_FOUND: Refusal = { error: "CREW_NOT_FOUND" };

/** Do something to a crew as someone in it, with the crew held. */
export async function inCrew<T>(
  db: Db,
  crewId: string,
  userId: string,
  act: (tx: DbTx) => Promise<T>,
): Promise<T | Refusal> {
  return db.transaction(async (tx) => {
    const crew = await lockCrew(tx, crewId);
    if (crew === null || (await switchOf(tx, crewId, userId)) === null)
      return NOT_FOUND;
    return act(tx);
  });
}

export async function nameCrew(
  db: Db,
  crewId: string,
  userId: string,
  raw: string | null,
): Promise<Refusal | null> {
  return inCrew(db, crewId, userId, async (tx) => {
    const named = readName(raw);
    if ("error" in named) return named;
    await setName(tx, crewId, named.name);
    return null;
  });
}

export async function replaceCrewLink(
  db: Db,
  crewId: string,
  userId: string,
  now: Date,
): Promise<{ readonly token: string } | Refusal> {
  return inCrew(db, crewId, userId, async (tx) => ({
    token: await replaceLink(tx, crewId, userId, now),
  }));
}

/** Turn the caller's own invitations on or off, or write down that home said the crew went quiet. */
export async function setInvitations(
  db: Db,
  crewId: string,
  userId: string,
  act: Extract<CrewAct, "on" | "mute" | "seen">,
  now: Date,
): Promise<Refusal | null> {
  return inCrew(db, crewId, userId, async (tx) => {
    const before = (await switchOf(tx, crewId, userId))!;
    const { person } = afterCrewAct(before, act, now.toISOString());
    await setSwitch(tx, crewId, userId, person);
    return null;
  });
}

/** Home has said that they were removed. Someone still in the crew has nothing to be told. */
export async function sayRemovalTold(
  db: Db,
  crewId: string,
  userId: string,
  now: Date,
): Promise<Refusal | null> {
  return db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) === null) return NOT_FOUND;
    const known =
      (await wasRemoved(tx, crewId, userId)) ||
      (await switchOf(tx, crewId, userId)) !== null;
    if (!known) return NOT_FOUND;
    await setRemovalTold(tx, crewId, userId, now);
    return null;
  });
}
