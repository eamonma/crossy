// Telling the person asked (PROTOCOL.md section 12h, "Someone with the room open" and "On a phone"; DESIGN.md
// D45). It happens after the ask is written and after whoever asked has been answered, so nothing they are
// answered, and no time it takes, says what is found out here: whether the person muted it, has a phone, or
// has the room open.
//
// The session is asked once, and again only for a browser too new for its maker to know. It tells the person in
// the room if they have it open, and sends to the phones and browsers named unless they are at it there. None
// are named for somebody who muted it.
//
// Nothing here logs a token, a name or a clue: a count, or an error's own code.
import { Copy } from "@crossy/copy/server";
import { askLine, askMuted, askSounds, wholeName } from "@crossy/protocol";
import type { AskToSend } from "@crossy/protocol";
import { crewIdsOf, crewsWithSwitch } from "../crews/repository";
import type { Db } from "../db/client";
import { sendWithPatience } from "../devices/again";
import { createPauses } from "../devices/pauses";
import {
  browsersRegisteredLately,
  devicesOf,
  forgetDead,
} from "../devices/repository";
import { faultForLog } from "../http/fault";
import type { AskCarrier, AskTeller, WrittenAsk } from "./port";
import { isListed } from "./reading";
import { asksOf } from "./repository";
import type { AskRow } from "./repository";

/** How long a restart waits for what is under way. */
const STOP_WAIT_MS = 5_000;
/** Above this many rooms that sounded, a new one first drops the ones whose five minutes are over. */
const SWEEP_THRESHOLD = 10_000;

export function createAskTeller(deps: {
  readonly db: Db;
  readonly carrier: AskCarrier;
  readonly now: () => Date;
}): AskTeller {
  const underWay = new Set<Promise<void>>();
  const pauses = createPauses();
  /**
   * When a room last sounded on somebody's phones, by room and person. Kept here and not stored, as the rate
   * limits are: a restart forgets it, and one more ask sounds.
   */
  const sounded = new Map<string, string>();

  async function tell(written: WrittenAsk): Promise<void> {
    const { db, carrier, now } = deps;
    const { gameId, userId, askedBy, clue } = written;
    const row = (await asksOf(db, userId, gameId)).find(
      ({ ask }) =>
        ask.by.userId === askedBy &&
        ask.clue.number === clue.number &&
        ask.clue.direction === clue.direction,
    );
    // Filled in since, over or taken away: there is nothing to say.
    if (row === undefined || !isListed(row)) return;
    const askedAt = now();
    const devices = (await isMutedFor(db, row, userId, askedBy))
      ? []
      : await devicesOf(db, userId);

    // Taken before it is sent, so two at one moment are one sound.
    const key = `${gameId}:${userId}`;
    const time = askedAt.toISOString();
    const last = sounded.get(key) ?? null;
    const sounds = devices.length > 0 && askSounds(last, time);
    if (sounds) {
      if (sounded.size > SWEEP_THRESHOLD)
        for (const [one, at] of sounded)
          if (askSounds(at, time)) sounded.delete(one);
      sounded.set(key, time);
    }
    const ask = {
      ...sayingOf(row),
      userId,
      by: askedBy,
      sounds,
      wasFilled: row.ask.wasFilled,
    };
    const { sent, failed, dead } = await sendWithPatience({
      devices,
      send: (to, again) => carrier.tell(again ? { ...ask, again } : ask, to),
      registeredLately: (addresses) =>
        browsersRegisteredLately(db, addresses, askedAt),
      pause: pauses.pause,
    });
    // No phone made a sound: they are at the room and were told there alone, or nothing arrived.
    if (sounds && sent === 0 && sounded.get(key) === time) sounded.delete(key);
    if (devices.length === 0) return;
    await forgetDead(db, dead, askedAt);
    console.log(
      `asks to phones: ${sent} sent, ${failed} failed, ${dead.length} gone`,
    );
  }

  const settled = (): Promise<void> =>
    pauses.without(async () => {
      while (underWay.size > 0) await Promise.all(underWay);
    });
  return {
    written(ask) {
      const work = tell(ask)
        .catch((error: unknown) => {
          console.error(`telling of an ask failed: ${faultForLog(error)}`);
        })
        .finally(() => underWay.delete(work));
      underWay.add(work);
    },
    settled,
    async stop() {
      let timer: NodeJS.Timeout | undefined;
      const enough = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, STOP_WAIT_MS);
      });
      await Promise.race([settled(), enough]);
      clearTimeout(timer);
    },
  };
}

/** The app's words for the same ask. INV-6: who, which clue and the clue's own words. */
function sayingOf({ face, ask }: AskRow): Omit<AskToSend, "sounds"> {
  const { text, ...clue } = ask.clue;
  const name = wholeName(ask.by.name) ?? Copy.common.someone;
  return {
    gameId: face.gameId,
    clue,
    askedAt: ask.askedAt,
    title: Copy.notifications.clue.title({ name, ...clue }),
    body: askLine(text),
  };
}

async function isMutedFor(
  db: Db,
  { muted, crewId, facts }: AskRow,
  userId: string,
  askedBy: string,
): Promise<boolean> {
  const theirs = await crewsWithSwitch(db, userId, null);
  const askers = new Set(await crewIdsOf(db, askedBy));
  return askMuted({
    room: muted,
    crew: theirs.find((crew) => crew.crewId === crewId)?.invitations ?? null,
    inRoom: facts.inRoom,
    shared: theirs
      .filter((crew) => askers.has(crew.crewId))
      .map((crew) => crew.invitations),
  });
}
