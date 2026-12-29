// A new crew before there is anything to keep. Pressing New crew opens its page with the reader at the
// table and sends nothing. The first thing worth keeping makes the crew: a name, the copied link, or a
// puzzle started with it. Those are on three pages, so what became of the crew is known here, in this
// page's memory: going back to an address that was the new crew's finds the crew it turned into.
import { colorForUser } from "@crossy/protocol";
import type { Crew, CrewPerson } from "@crossy/protocol";
import type { IdentitySession } from "../identity";
import { NEW_CREW } from "../nav";
import { slotForWireColor } from "../ui/identityRoster";
import type { Answer, CrewsApi } from "./api";

/** Somebody as a crew would have them, in the colour they have everywhere else. */
export const personAs = (
  who: Pick<CrewPerson, "userId" | "name" | "avatarUrl">,
): CrewPerson => ({
  userId: who.userId,
  name: who.name,
  avatarUrl: who.avatarUrl,
  slot: slotForWireColor(colorForUser(who.userId)) ?? 0,
  joinedAt: null,
  asked: false,
});

/** The crew that New crew opens, which is on no server. */
export const unkeptCrew = ({
  userId,
  displayName,
  avatarUrl,
}: IdentitySession): Crew => ({
  crewId: NEW_CREW,
  name: null,
  madeBy: userId,
  canRemove: userId,
  people: [personAs({ userId, name: displayName, avatarUrl })],
  you: { invitations: "on", asked: [] },
  on: [],
  making: [],
  lastSolvedAt: null,
});

interface Kept {
  readonly you: string;
  readonly asked: Promise<Answer<Crew>>;
  crew: Crew | null;
}
let kept: Kept | null = null;

/** The next new crew is another: New crew was pressed, or the last one was left. */
export function forgetNewCrew(): void {
  kept = null;
}

/** The crew that the new one became, or null while there is nothing to keep. */
export const keptCrew = (you: string): Crew | null =>
  kept?.you === you ? kept.crew : null;

/** Make the crew, once however many things ask for it, and call it `name`. */
export async function keepNewCrew(
  desk: {
    readonly api: Pick<CrewsApi, "make" | "name">;
    readonly you: string;
    readonly reload: () => void;
  },
  name: string | null = null,
): Promise<Answer<Crew>> {
  if (kept?.you !== desk.you) {
    const mine: Kept = {
      you: desk.you,
      crew: null,
      asked: desk.api
        .make(name === null ? {} : { name })
        .then((answer): Answer<Crew> => {
          if (!answer.ok) {
            if (kept === mine) kept = null;
            return answer;
          }
          mine.crew = answer.value.crew;
          return { ok: true, value: mine.crew };
        }),
    };
    kept = mine;
  }
  const mine = kept;
  const made = await mine.asked;
  if (!made.ok) return made;
  let answer = made;
  // Made a moment before by something that had no name for it.
  if (name !== null && mine.crew!.name !== name) {
    const named = await desk.api.name(made.value.crewId, name);
    if (!named.ok) return named;
    mine.crew = named.value;
    answer = named;
  }
  desk.reload();
  return answer;
}

/** The crews a page can choose from, and the one it was opened for. A page opened for the new crew has it
 * among them, and then the crew it became. */
export function crewsToChoose(
  desk: { readonly you: string; readonly newCrew: Crew },
  crews: readonly Crew[],
  opened: string | undefined,
): { readonly crews: readonly Crew[]; readonly opened: string | undefined } {
  if (opened !== NEW_CREW) return { crews, opened };
  const crew = keptCrew(desk.you) ?? desk.newCrew;
  return {
    crews: crews.some((one) => one.crewId === crew.crewId)
      ? crews
      : [crew, ...crews],
    opened: crew.crewId,
  };
}
