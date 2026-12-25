// Where a person's invitations show, given the answer to `GET /invitations` and where the person is
// (PROTOCOL.md section 12d, "Where an invitation shows"). Pinned by vectors/crews/placement.json; the
// phones port this file. Pure: an app keeps what is drawn and passes it back as `shown`.
import { at } from "./order";
import type { InvitationKind } from "./state";

/** How long the page has to be left alone before a card may push it down. */
export const STILL_MS = 1000;

export interface WaitingToPlace {
  readonly id: string;
  readonly kind: InvitationKind;
  readonly crewId: string;
  readonly askedAt: string;
  /** Not yet put aside or seen. */
  readonly toast: boolean;
  /** The finished room this follows. */
  readonly fromGameId?: string | null;
}

interface OthersToPlace {
  readonly id: string;
  readonly crewId: string;
}

/** The answer to `GET /invitations`, reduced to what decides where things go. */
export interface InvitationsToPlace {
  readonly waiting: readonly WaitingToPlace[];
  readonly passed: readonly OthersToPlace[];
  readonly ended: readonly OthersToPlace[];
  /** Ids the app gives them: `quiet:{crewId}`, `removed:{crewId}`. */
  readonly notices: readonly { readonly id: string }[];
}

export type Place =
  | {
      readonly at: "home";
      /** The page is scrolled to its top. */
      readonly top: boolean;
      /** Milliseconds since the last press or key, or null for none. */
      readonly sincePress: number | null;
      /** An invitation this person has just brought back with Undo. */
      readonly undo?: string;
    }
  | {
      readonly at: "elsewhere";
      /** Under a sheet or a dialog. */
      readonly covered?: boolean;
    }
  | { readonly at: "board" }
  | {
      readonly at: "finish";
      readonly gameId: string;
      /** As the game view gives it: null for someone who is not in the crew. */
      readonly crewId: string | null;
      readonly completedAt: string;
      /** The titles are running. */
      readonly playing?: boolean;
    };

/** One card in the band. `ended` is on a card that says something is over. */
export interface BandCard {
  readonly id: string;
  readonly ended?: true;
}

export interface BandGroup {
  readonly crewId: string;
  readonly cards: readonly BandCard[];
}

/** The top of home. */
export interface Band {
  readonly heading: "waiting" | "away";
  /** One card on its own, or a line for each of several. */
  readonly as: "card" | "lines";
  readonly groups: readonly BandGroup[];
}

export interface PlacementInput {
  readonly list: InvitationsToPlace;
  readonly place: Place;
  /** What home shows now. Left out when home is being opened. */
  readonly shown?: {
    readonly band: readonly BandGroup[];
    readonly notices: readonly string[];
  };
  readonly lessMotion?: boolean;
}

export type InvitationToast =
  | { readonly id: string }
  /** Several at once lead home. `ids` are what the cross puts aside. */
  | { readonly several: number; readonly ids: readonly string[] };

export interface Placement {
  readonly count: number;
  readonly band: Band | null;
  /** Below the rooms, under "you said not now". */
  readonly passed: readonly string[];
  readonly notices: readonly string[];
  readonly toast: InvitationToast | null;
  /** The one a finish shows. */
  readonly card: string | null;
  readonly arrives: {
    readonly ids: readonly string[];
    readonly slides: boolean;
  } | null;
  /** Now seen: mark each `aside`, so no toast follows. */
  readonly aside: readonly string[];
  /** Now said: mark each `told`. */
  readonly told: readonly string[];
}

const NOTHING: Placement = {
  count: 0,
  band: null,
  passed: [],
  notices: [],
  toast: null,
  card: null,
  arrives: null,
  aside: [],
  told: [],
};

export function placeInvitations(input: PlacementInput): Placement {
  const { list, place } = input;
  const count = list.waiting.length;
  switch (place.at) {
    case "home":
      return atHome(input, place);
    case "elsewhere": {
      const fresh = list.waiting.filter((i) => i.toast).map((i) => i.id);
      if (place.covered === true || fresh.length === 0) {
        return { ...NOTHING, count };
      }
      const toast =
        fresh.length === 1 ? { id: fresh[0]! } : { several: count, ids: fresh };
      return { ...NOTHING, count, toast };
    }
    case "board":
      return { ...NOTHING, count };
    case "finish": {
      const own = list.waiting.filter((i) => followsFinish(i, place));
      // A puzzle, or one being made, comes before a question.
      const next = own.find((i) => i.kind !== "crew") ?? own[0];
      if (next === undefined) return { ...NOTHING, count };
      // Left out of the count from the first title on, so the number never gives the card away.
      if (place.playing === true) return { ...NOTHING, count: count - 1 };
      return {
        ...NOTHING,
        count: count - 1,
        card: next.id,
        aside: next.toast ? [next.id] : [],
      };
    }
  }
}

/** Whether an invitation is what comes after this finish, and not only something else that waits. */
function followsFinish(
  invitation: WaitingToPlace,
  finish: Extract<Place, { at: "finish" }>,
): boolean {
  if (invitation.fromGameId === finish.gameId) return true;
  return (
    invitation.kind !== "crew" &&
    invitation.crewId === finish.crewId &&
    at(invitation.askedAt) >= at(finish.completedAt)
  );
}

function atHome(
  { list, shown, lessMotion }: PlacementInput,
  place: Extract<Place, { at: "home" }>,
): Placement {
  const still =
    place.top && (place.sincePress === null || place.sincePress >= STILL_MS);
  const drawn = new Set<string>(shown?.notices);
  for (const group of shown?.band ?? []) {
    for (const card of group.cards) drawn.add(card.id);
  }
  const mayDraw = ({ id }: { readonly id: string }): boolean =>
    shown === undefined || drawn.has(id) || still || id === place.undo;

  const waiting = list.waiting.filter(mayDraw);
  const ended = list.ended.filter(mayDraw);
  const notices = list.notices.filter(mayDraw).map((n) => n.id);

  const over = new Set(ended.map((i) => i.id));
  const waits = new Set(waiting.map((i) => i.id));
  // What is drawn keeps its place. A card that says something is over stays though the list has let it
  // go, since telling the server it was said is what took it off the list.
  const groups = (shown?.band ?? [])
    .map((group) => ({
      crewId: group.crewId,
      cards: group.cards.flatMap((card): BandCard[] => {
        if (waits.has(card.id)) return [{ id: card.id }];
        return card.ended === true || over.has(card.id)
          ? [{ id: card.id, ended: true }]
          : [];
      }),
    }))
    .filter((group) => group.cards.length > 0);

  const comesIn = (i: OthersToPlace): boolean => !drawn.has(i.id);
  const above: { crewId: string; cards: BandCard[] }[] = [];
  const below: { crewId: string; cards: BandCard[] }[] = [];
  for (const { crewId, cards } of byCrew(waiting.filter(comesIn))) {
    const group = groups.find((g) => g.crewId === crewId);
    if (group === undefined) above.push({ crewId, cards });
    else group.cards.unshift(...cards);
  }
  for (const { crewId, cards } of byCrew(ended.filter(comesIn))) {
    const lines = cards.map((card) => ({ ...card, ended: true as const }));
    const group = [...above, ...groups].find((g) => g.crewId === crewId);
    if (group === undefined) below.push({ crewId, cards: lines });
    else group.cards.push(...lines);
  }
  const all = [...above, ...groups, ...below];
  const cards = all.flatMap((group) => group.cards);
  const arrived = [...cards.map((card) => card.id), ...notices].filter(
    (id) => !drawn.has(id),
  );

  return {
    ...NOTHING,
    count: list.waiting.length,
    band:
      cards.length === 0
        ? null
        : {
            heading: cards.some((card) => card.ended !== true)
              ? "waiting"
              : "away",
            as: cards.length === 1 ? "card" : "lines",
            groups: all,
          },
    passed: list.passed.map((i) => i.id),
    notices,
    arrives:
      shown === undefined || arrived.length === 0
        ? null
        : { ids: arrived, slides: lessMotion !== true },
    aside: cards
      .map((card) => card.id)
      .filter((id) => list.waiting.some((i) => i.id === id && i.toast)),
    told: cards.map((card) => card.id).filter((id) => over.has(id)),
  };
}

/** Rows as groups, a crew each, in the order the crews first come up. */
function byCrew(
  rows: readonly OthersToPlace[],
): { crewId: string; cards: BandCard[] }[] {
  const groups: { crewId: string; cards: BandCard[] }[] = [];
  for (const { id, crewId } of rows) {
    const group = groups.find((g) => g.crewId === crewId);
    if (group === undefined) groups.push({ crewId, cards: [{ id }] });
    else group.cards.push({ id });
  }
  return groups;
}
