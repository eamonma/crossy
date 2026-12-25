// A crew as it is named and drawn beside something else, and its reader. A leaf of its own so that the
// Slop wire can carry a crew (PROTOCOL.md section 12e, `SlopWait.crew`) without the two wires importing
// each other.
import {
  check,
  fields,
  isCount,
  isFlag,
  isText,
  isTime,
  orNull,
  rows,
} from "../reading";
import { SLOT_COUNT } from "../room-colors";

/** Someone with a chair at the table. */
export interface CrewPerson {
  readonly userId: string;
  /** Null for an account that has not chosen a name, which an app reads "Someone". */
  readonly name: string | null;
  readonly avatarUrl: string | null;
  /** Their colour in this crew, a roster slot from 0 to 11 (`vectors/identity/roster.json`). */
  readonly slot: number;
  /** Null for someone who has not answered. */
  readonly joinedAt: string | null;
  /** They have been asked and have not come in. Never says whether they have pressed Not now. */
  readonly asked: boolean;
}

/** A crew as it is named and drawn beside something else. */
export interface CrewBrief {
  readonly crewId: string;
  /** Null when nobody named it. Each app then says its people (`crewTitle`). */
  readonly name: string | null;
  /** In the order their chairs were set (`chairOrder`). */
  readonly people: readonly CrewPerson[];
}

export const isSlot = (v: unknown): v is number => isCount(v) && v < SLOT_COUNT;

function person(value: unknown): CrewPerson {
  const o = fields(value);
  return {
    userId: check(o.userId, isText),
    name: check(o.name, orNull(isText)),
    avatarUrl: check(o.avatarUrl, orNull(isText)),
    slot: check(o.slot, isSlot),
    joinedAt: check(o.joinedAt, orNull(isTime)),
    asked: check(o.asked, isFlag),
  };
}

/** Throws `Unreadable` for a crew that does not read. A person who does not read is dropped alone. */
export function crewBrief(value: unknown): CrewBrief {
  const o = fields(value);
  return {
    crewId: check(o.crewId, isText),
    name: check(o.name, orNull(isText)),
    people: rows(o.people, person),
  };
}
