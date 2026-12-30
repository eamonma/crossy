// Invitations as notifications (PROTOCOL.md section 12d, "Notifications"; design/crews/ARCHITECTURE.md
// section 5). A notification is a row of its person's list, said once: it goes out only while that list
// has the invitation waiting, so mute, quiet and what is held back need no rules here. It happens after the
// invitation is committed and after whoever started has been answered, and nothing waits for it.
//
// Nothing here logs a token, a name or a title: a count, or an error's own code.
import { Copy } from "@crossy/copy/server";
import { wholeName } from "@crossy/protocol";
import type { InvitationToSend } from "@crossy/protocol";
import type { Db } from "../db/client";
import { sendWithPatience } from "../devices/again";
import { createPauses } from "../devices/pauses";
import type { Pauses } from "../devices/pauses";
import {
  browsersRegisteredLately,
  devicesOf,
  forgetDead,
} from "../devices/repository";
import type { Asked } from "./invitation-rows";
import { listsFor } from "./invitations";
import type {
  InvitationNotifier,
  InvitationPush,
  Pushed,
  Written,
} from "./push";
import { puzzlesOf } from "./repository";

/**
 * How long a question waits. Making a crew and starting its next puzzle is one press and two requests, and
 * the puzzle then holds the question back; and somebody still looking at the finish has seen it by then.
 */
export const QUESTION_WAIT_MS = 15_000;
/** How long a restart waits for what is under way. */
const STOP_WAIT_MS = 5_000;
/** The most of a puzzle's title that is sent, in characters. A lock screen shows about 35. */
const TITLE_MAX = 100;

export interface NotifierDeps {
  readonly db: Db;
  readonly push: InvitationPush;
  readonly now: () => Date;
  readonly questionWaitMs?: number;
}

export function createInvitationNotifier(
  deps: NotifierDeps,
): InvitationNotifier {
  const waitMs = deps.questionWaitMs ?? QUESTION_WAIT_MS;
  const underWay = new Set<Promise<void>>();
  const pauses = createPauses();

  function send(invitations: readonly Written[], afterMs: number): void {
    if (invitations.length === 0) return;
    const work = pauses
      .pause(afterMs)
      .then(() => tell(deps, pauses, invitations))
      .catch((error: unknown) => {
        console.error(`invitations to phones failed: ${codeOf(error)}`);
      })
      .finally(() => underWay.delete(work));
    underWay.add(work);
  }
  const settled = (): Promise<void> =>
    pauses.without(async () => {
      while (underWay.size > 0) await Promise.all(underWay);
    });

  return {
    written(invitations) {
      send(
        invitations.filter(({ kind }) => kind !== "crew"),
        0,
      );
      send(
        invitations.filter(({ kind }) => kind === "crew"),
        waitMs,
      );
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

/** One start or one asking: everyone it wrote to. */
async function tell(
  { db, push, now }: NotifierDeps,
  { pause }: Pauses,
  invitations: readonly Written[],
): Promise<void> {
  const askedAt = now();
  const sending: Promise<Pushed>[] = [];
  // One person at a time, so a full table does not take every connection from the people asking.
  for (const { id, userId } of invitations) {
    const devices = await devicesOf(db, userId);
    if (devices.length === 0) continue;
    const invitation = await invitationToSend(db, id, userId, askedAt);
    if (invitation === null) continue;
    sending.push(
      sendWithPatience({
        devices,
        send: (to) => push.send(invitation, to),
        registeredLately: (addresses) =>
          browsersRegisteredLately(db, addresses, askedAt),
        pause,
      }),
    );
  }
  if (sending.length === 0) return;
  const pushed = await Promise.all(sending);
  const dead = pushed.flatMap((one) => one.dead);
  await forgetDead(db, dead, askedAt);
  const total = (of: "sent" | "failed"): number =>
    pushed.reduce((sum, one) => sum + one[of], 0);
  console.log(
    `invitations to phones: ${total("sent")} sent, ${total("failed")} failed, ${dead.length} gone`,
  );
}

/** What a person's phone says of one of their invitations now, or null when it has nothing to say. */
async function invitationToSend(
  db: Db,
  id: string,
  userId: string,
  now: Date,
): Promise<InvitationToSend | null> {
  const { asked, lists } = await listsFor(db, userId, now);
  const row = asked.find((one) => one.id === id);
  // Seen already, on any device, is `aside`. An asker whose account has gone in the meantime is nobody
  // to say.
  if (row === undefined || !lists.waiting.includes(id)) return null;
  if ((row.asideAt ?? null) !== null || row.asker === null) return null;
  const name = wholeName(row.asker.name) ?? Copy.common.someone;
  const words = await wordsOf(db, row, name);
  return {
    invitationId: id,
    kind: row.kind,
    crewId: row.crewId,
    gameId: row.gameId,
    ...(row.roomId !== null && { waitingRoomId: row.roomId }),
    askedAt: row.askedAt,
    ...words,
  };
}

/**
 * The app's words for the same invitation: a puzzle's crew stands under it, a question names its own. Of a
 * puzzle being made they say who and not what about, since Slop has not read the words yet.
 */
async function wordsOf(
  db: Db,
  { kind, gameId, crewName }: Asked,
  name: string,
): Promise<{ readonly title: string; readonly body: string | null }> {
  if (kind === "wait")
    return { title: Copy.notifications.making({ name }), body: crewName };
  if (gameId === null)
    return {
      title:
        crewName === null
          ? Copy.notifications.askedUnnamed({ name })
          : Copy.notifications.asked({ name, crew: crewName }),
      body: null,
    };
  const { face } = (await puzzlesOf(db, [gameId])).get(gameId)!;
  const title = face.title?.trim() ?? "";
  return {
    title: Copy.notifications.started({
      name,
      title:
        title === ""
          ? Copy.common.untitledRoom({ cols: face.cols, rows: face.rows })
          : cut(title),
    }),
    body: crewName,
  };
}

function cut(title: string): string {
  const characters = [...title];
  return characters.length <= TITLE_MAX
    ? title
    : `${characters
        .slice(0, TITLE_MAX - 1)
        .join("")
        .trimEnd()}…`;
}

/** An error by its code or its kind. Its message can hold what was in the query. */
function codeOf(error: unknown): string {
  const { code } = (error ?? {}) as { code?: unknown };
  if (typeof code === "string") return code;
  return error instanceof Error ? error.name : "unknown";
}
