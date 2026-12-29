// One person's invitations while the app is open: the one read behind home, the toast and the count
// (`GET /invitations`, PROTOCOL.md section 12d), when it is asked, and what each answer does. Where
// anything shows is `placeInvitations` (vectors/crews/placement.json) and never decided here: this
// tells it where the person is and what is drawn, and keeps what it says. Rooms somebody asked the reader
// in about a clue (`GET /asks`, section 12h) are read at the same moments and shown by the same rules, in
// turn with invitations (design/solve/ASKING.md A24).
import { QUESTION_KEPT_MS, placeInvitations } from "@crossy/protocol";
import type {
  AskedRoom,
  EndedInvitation,
  Invitations,
  InvitationsToPlace,
  InvitationToast,
  JoinedInvitation,
  PassedInvitation,
  Place,
  Placement,
  WaitingInvitation,
} from "@crossy/protocol";
import type { Moment } from "../net/moments";
import type { Answer, CrewsApi } from "./api";
import type { Answer as AskAnswer, AsksApi } from "../asks/api";
import type { SeenAsks } from "../asks/seen";
import { withoutDismissed } from "../asks/dismissals";
import type { Dismissals } from "../asks/dismissals";
import { askId, freshIn } from "../asks/waiting";

/** Every half minute, and at a finish every ten seconds for three minutes: that is where the others are
 * being asked. */
export const SLOW_MS = 30_000;
export const FAST_MS = 10_000;
export const FAST_FOR_MS = 3 * 60_000;
/** While a card is held back so the page does not move, how often to see whether it may come in. */
const HELD_MS = 1000;

export type AnyInvitation =
  WaitingInvitation | PassedInvitation | EndedInvitation;

export interface InvitationsView {
  /** Null until the first answer. */
  readonly list: Invitations | null;
  readonly placement: Placement | null;
  /** Everything that has been in the list since the app opened: a card that says something is over
   * stays on screen after the list has let it go. */
  readonly rows: ReadonlyMap<string, AnyInvitation>;
  readonly asks: AsksView;
  /** Something waits that has been neither seen nor put away. */
  readonly unseen: boolean;
}

export interface AsksView {
  /** Every room with an ask waiting, as the server has it: what was dismissed may still be in it. Null until
   * the first answer. */
  readonly rooms: readonly AskedRoom[] | null;
  /** How many answers have come, so home can wait for one of its own. */
  readonly read: number;
  /** The rooms that the one message is about now, with what has not been seen in each. It is never up
   * together with `placement.toast`. */
  readonly toast: readonly AskedRoom[] | null;
  /** The rooms that count as waiting at home: none that is muted, and not the one that is open. */
  readonly count: number;
}

/** A room whose asks are on screen, on home's card or in the room itself. */
export type AsksOnScreen = Pick<
  AskedRoom,
  "gameId" | "muted" | "inRoom" | "asks"
>;

type InvitationsApi = Pick<
  CrewsApi,
  "invitations" | "joinInvitation" | "mark" | "me"
>;

export interface InvitationStoreDeps {
  /** Null for an account without crews, which has no invitations. */
  readonly api: () => InvitationsApi | null;
  readonly asks: Pick<AsksApi, "all" | "mute">;
  readonly seen: SeenAsks;
  /** What the reader is done with, which the server may not have heard of yet. */
  readonly dismissals: Pick<Dismissals, "without" | "subscribe">;
  /** Muted, by its own switch or a crew's. */
  readonly quiet: (room: AsksOnScreen) => boolean;
  readonly hidden: () => boolean;
  /** Told now and then in the first hour that nobody looks. Returns how to stop. */
  readonly hiddenMoments: (tell: () => void) => () => void;
  /** Which of several tabs reads while hidden. */
  readonly tabs: { readonly read: () => void; readonly mayRead: () => boolean };
  /** Whether this account's tab reads while hidden at all. */
  readonly mayAskHidden: () => boolean;
  /** Whether an ask could come that would be said, given the rooms known to be muted. */
  readonly couldAsk: (muted: (gameId: string) => boolean) => boolean;
  /** Told at good moments to ask again. Returns how to stop. */
  readonly moments: (
    tell: (moment: Moment) => void,
    every: number,
  ) => () => void;
  readonly now: () => number;
  readonly lessMotion: () => boolean;
  /** The crews the reader has just left, which invite them to nothing (leaving.ts). */
  readonly left: () => ReadonlySet<string>;
}

/** Where the person is, asked each time it matters: how far down home is, and when they last pressed,
 * change without anything being drawn again. */
export type PlaceSource = () => Place;

export const noticeId = (notice: Invitations["notices"][number]): string =>
  `${notice.kind}:${notice.crew.crewId}`;

export function toPlace(list: Invitations): InvitationsToPlace {
  return {
    waiting: list.waiting.map((row) => ({
      id: row.invitationId,
      kind: row.kind,
      crewId: row.crew.crewId,
      askedAt: row.askedAt,
      toast: row.toast,
      fromGameId: row.fromGameId,
    })),
    passed: list.passed.map(idOf),
    ended: list.ended.map(idOf),
    notices: list.notices.map((notice) => ({ id: noticeId(notice) })),
  };
}
const idOf = (row: AnyInvitation) => ({
  id: row.invitationId,
  crewId: row.crew.crewId,
});

/** Rooms with something unseen, as the rules for invitations take them: a thing each. */
const asksToPlace = (rooms: readonly AskedRoom[]): InvitationsToPlace => ({
  waiting: rooms.map(({ gameId, asks }) => ({
    id: gameId,
    kind: "puzzle",
    crewId: "",
    askedAt: asks[0]!.askedAt,
    toast: true,
  })),
  passed: [],
  ended: [],
  notices: [],
});

function without<T extends object, K extends keyof T>(
  row: T,
  key: K,
): Omit<T, K> {
  const rest = { ...row };
  delete (rest as Partial<T>)[key];
  return rest;
}

export class InvitationStore {
  private view: InvitationsView = {
    list: null,
    placement: null,
    rows: new Map(),
    asks: { rooms: null, read: 0, toast: null, count: 0 },
    unseen: false,
  };
  /** As the server last had it, and as answers have changed it since. */
  private list: Invitations | null = null;
  private listeners = new Set<() => void>();
  private places: PlaceSource[] = [];
  private base: "elsewhere" | "board" = "elsewhere";
  private tag: string | null = null;
  /** Answers come back in any order, and one asked for before an answer was given is out of date. */
  private turn = 0;
  private undone: string | null = null;
  /** Ended cards put away with Done, which the list may still hold for a moment. */
  private done = new Set<string>();
  /** Already sent, so a card drawn again is not marked again. */
  private marked = new Set<string>();
  private stopMoments: (() => void) | null = null;
  private every = 0;
  private heldTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private rooms: readonly AskedRoom[] | null = null;
  private read = 0;
  private asksTag: string | null = null;
  private asksTurn = 0;
  private open: string | null = null;
  private drawn: (readonly AsksOnScreen[])[] = [];
  /** Which of the two the one message is about, for as long as it stands. */
  private up: "invitation" | "asks" | null = null;

  constructor(private readonly deps: InvitationStoreDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSnapshot = (): InvitationsView => this.view;

  start(): () => void {
    this.running = true;
    this.pace();
    this.ask();
    const stopHidden = this.deps.hiddenMoments(this.askHidden);
    const stopSeen = this.deps.seen.subscribe(this.settle);
    const stopDismissed = this.deps.dismissals.subscribe(this.settle);
    return () => {
      this.running = false;
      this.turn += 1;
      this.asksTurn += 1;
      stopHidden();
      stopSeen();
      stopDismissed();
      this.stopMoments?.();
      this.stopMoments = null;
      this.every = 0;
      this.hold(false);
    };
  }

  /** Say where the person is until the returned function is called. The latest to say so is right. */
  readonly stand = (place: PlaceSource): (() => void) => {
    this.places.push(place);
    this.moved();
    return () => {
      this.places = this.places.filter((one) => one !== place);
      this.moved();
    };
  };

  /** Where the person is when no screen says: an ordinary page, or one that is a board. `open` is the
   * room it is the board of. */
  readonly on = (base: "elsewhere" | "board", open: string | null): void => {
    if (base === this.base && open === this.open) return;
    this.base = base;
    this.open = open;
    this.moved();
  };

  /** Ask the server for everything now. What comes back is shown unless something has been answered
   * since. */
  readonly ask = (): void => {
    if (!this.running) return;
    this.pace();
    this.deps.tabs.read();
    this.askInvitations();
    this.askAsks();
  };

  private readonly askHidden = (): void => {
    if (!this.deps.mayAskHidden() || !this.deps.tabs.mayRead()) return;
    const muted = new Set(
      [...(this.rooms ?? []), ...this.drawn.flat()]
        .filter((room) => room.muted)
        .map((room) => room.gameId),
    );
    const asks = this.deps.couldAsk((gameId) => muted.has(gameId));
    if (!asks && this.deps.api() === null) return;
    this.deps.tabs.read();
    this.askInvitations();
    if (asks) this.askAsks();
  };

  readonly askInvitations = (): void => {
    if (!this.running) return;
    const api = this.deps.api();
    const mine = ++this.turn;
    if (api === null) return this.list === null ? undefined : this.show(null);
    void api.invitations(this.tag).then((answer) => {
      if (mine !== this.turn || !answer.ok) return;
      if (answer.value === null) return this.settle();
      this.tag = answer.value.tag;
      this.show(answer.value.list);
    });
  };

  readonly askAsks = (): void => {
    if (!this.running) return;
    const mine = ++this.asksTurn;
    void this.deps.asks.all(this.asksTag).then((answer) => {
      if (mine !== this.asksTurn || !answer.ok) return;
      this.read += 1;
      if (answer.value !== null) {
        this.asksTag = answer.value.tag;
        this.rooms = answer.value.asks.rooms;
      }
      this.settle();
    });
  };

  /** Say which asks are on screen until the returned function is called. They are seen as soon as
   * somebody looks at the page. */
  readonly onScreen = (rooms: readonly AsksOnScreen[]): (() => void) => {
    this.drawn.push(rooms);
    this.settle();
    return () => {
      this.drawn = this.drawn.filter((one) => one !== rooms);
      this.settle();
    };
  };

  /** The message's cross, and going where it leads. */
  readonly putAsksAside = (rooms: readonly AsksOnScreen[]): void => {
    this.deps.seen.add(idsOf(rooms));
    this.settle();
  };

  /** The reader's switch for one room. */
  readonly muteRoom = async (
    gameId: string,
    muted: boolean,
  ): Promise<AskAnswer<true>> => {
    const put = (to: boolean): void => {
      this.asksTurn += 1;
      this.asksTag = null;
      this.rooms =
        this.rooms?.map((room) =>
          room.gameId === gameId ? { ...room, muted: to } : room,
        ) ?? null;
      this.settle();
    };
    put(muted);
    const answer = await this.deps.asks.mute(gameId, muted);
    if (!answer.ok) put(!muted);
    return answer;
  };

  /** Look again at where things go, with the same list. */
  readonly settle = (): void => this.show(this.list);

  /** Not now: kept below the rooms, and nobody is told. Undo within a moment brings it back. */
  readonly pass = (id: string): Promise<Answer<true>> =>
    this.answer(id, "passed", (list) => {
      const row = list.waiting.find((one) => one.invitationId === id);
      if (row === undefined) return list;
      return {
        ...list,
        waiting: list.waiting.filter((one) => one !== row),
        passed: [
          {
            ...without(row, "toast"),
            keptUntil:
              row.kind === "crew"
                ? new Date(this.deps.now() + QUESTION_KEPT_MS).toISOString()
                : null,
          } as PassedInvitation,
          ...list.passed,
        ],
      };
    });

  readonly undo = (id: string): Promise<Answer<true>> => {
    this.undone = id;
    return this.answer(id, "waiting", (list) => {
      const row = list.passed.find((one) => one.invitationId === id);
      if (row === undefined) return list;
      return {
        ...list,
        passed: list.passed.filter((one) => one !== row),
        waiting: [
          { ...without(row, "keptUntil"), toast: false } as WaitingInvitation,
          ...list.waiting,
        ],
      };
    });
  };

  /** The toast's cross, for each invitation it stood for. */
  readonly putAside = (ids: readonly string[]): void => {
    this.seen(ids);
    this.settle();
  };

  /** Clear a card with nothing to join. It has been told already. */
  readonly clear = (id: string): void => {
    this.done.add(id);
    this.settle();
  };

  readonly join = async (id: string): Promise<Answer<JoinedInvitation>> => {
    this.turn += 1;
    const answer = await this.crews().joinInvitation(id);
    if (answer.ok && this.list !== null)
      this.show({
        ...this.list,
        waiting: this.list.waiting.filter((r) => r.invitationId !== id),
        passed: this.list.passed.filter((r) => r.invitationId !== id),
      });
    this.ask();
    return answer;
  };

  /** Answer something home says once about a crew. */
  readonly answerNotice = async (
    notice: Invitations["notices"][number],
    keepShowing: boolean,
  ): Promise<Answer<true>> => {
    this.turn += 1;
    if (this.list !== null)
      this.show({
        ...this.list,
        notices: this.list.notices.filter((one) => one !== notice),
      });
    const answer = await this.crews().me(
      notice.crew.crewId,
      keepShowing ? { invitations: "on" } : { seen: notice.kind },
    );
    this.tag = null;
    this.askInvitations();
    return answer;
  };

  private async answer(
    id: string,
    mark: "passed" | "waiting",
    change: (list: Invitations) => Invitations,
  ): Promise<Answer<true>> {
    this.turn += 1;
    if (this.list !== null) this.show(change(this.list));
    const answer = await this.crews().mark(id, mark);
    // Right or wrong, the server has the last word.
    this.tag = null;
    this.askInvitations();
    return answer;
  }

  /** What is in the list came from here. */
  private crews(): InvitationsApi {
    return this.deps.api()!;
  }

  /** A change of screen: home is drawn afresh, and a finish is asked about at once. */
  private moved(): void {
    this.view = { ...this.view, placement: null };
    this.settle();
    this.pace();
  }

  private place(): Place {
    const place: Place = this.places.at(-1)?.() ?? { at: this.base };
    return place.at === "home" && this.undone !== null
      ? { ...place, undo: this.undone }
      : place;
  }

  private show(all: Invitations | null): void {
    this.list = all;
    const list = all && ofOtherCrews(all, this.deps.left());
    if (list === null) {
      this.view = { ...this.view, list, placement: null };
      this.showAsks(this.place());
      return this.tell();
    }
    const rows = new Map(this.view.rows);
    for (const row of [...list.waiting, ...list.passed, ...list.ended])
      rows.set(row.invitationId, row);
    const place = this.place();
    const was = this.view.placement;
    const placement = placeInvitations({
      list: toPlace({
        ...list,
        waiting: list.waiting.map((row) =>
          this.marked.has(`aside:${row.invitationId}`)
            ? { ...row, toast: false }
            : row,
        ),
        ended: list.ended.filter((row) => !this.done.has(row.invitationId)),
      }),
      place,
      lessMotion: this.deps.lessMotion(),
      ...(place.at === "home" && was !== null
        ? {
            shown: {
              band: (was.band?.groups ?? [])
                .map((group) => ({
                  ...group,
                  cards: group.cards.filter((card) => !this.done.has(card.id)),
                }))
                .filter((group) => group.cards.length > 0),
              notices: was.notices,
            },
          }
        : {}),
    });
    this.view = { ...this.view, list, placement, rows };
    if (this.undone !== null && placement.arrives?.ids.includes(this.undone))
      this.undone = null;
    if (!this.deps.hidden()) {
      this.seen(placement.aside);
      for (const id of placement.told) this.markOnce(id, "told");
    }
    this.hold(place.at === "home" && heldBack(list, placement, this.done));
    this.showAsks(place);
    this.tell();
  }

  /** Asks by the same rules as invitations, and one message for both: whichever is up stays up. */
  private showAsks(place: Place): void {
    const { seen, quiet, hidden } = this.deps;
    const drawn = this.drawn.flat();
    if (!hidden()) seen.add(idsOf(drawn));
    const loud = withoutDismissed(
      this.deps.dismissals,
      this.rooms ?? [],
    ).filter((room) => !quiet(room));
    const fresh = loud.flatMap((room) => freshIn(room, seen.has) ?? []);
    const own = placeInvitations({ list: asksToPlace(fresh), place }).toast;
    const { list, placement } = this.view;
    const theirs = placement?.toast ?? null;
    this.up =
      own !== null && (theirs === null || this.up === "asks")
        ? "asks"
        : theirs === null
          ? null
          : "invitation";
    this.view = {
      ...this.view,
      placement:
        placement !== null && this.up === "asks"
          ? { ...placement, toast: null }
          : placement,
      asks: {
        rooms: this.rooms,
        read: this.read,
        toast: this.up === "asks" ? ofToast(own!, fresh) : null,
        count: loud.filter((room) => room.gameId !== this.open).length,
      },
      unseen:
        fresh.length > 0 ||
        drawn.some(
          (room) => !quiet(room) && freshIn(room, seen.has) !== null,
        ) ||
        (list?.waiting ?? []).some(
          (row) => row.toast && !this.marked.has(`aside:${row.invitationId}`),
        ),
    };
  }

  private seen(ids: readonly string[]): void {
    for (const id of ids) this.markOnce(id, "aside");
  }
  private markOnce(id: string, mark: "aside" | "told"): void {
    const key = `${mark}:${id}`;
    if (this.marked.has(key)) return;
    this.marked.add(key);
    void this.crews()
      .mark(id, mark)
      .then((answer) => {
        // Said again the next time it is drawn.
        if (!answer.ok) this.marked.delete(key);
      });
  }

  private hold(on: boolean): void {
    if (on === (this.heldTimer !== null)) return;
    if (this.heldTimer !== null) clearInterval(this.heldTimer);
    this.heldTimer = on ? setInterval(this.settle, HELD_MS) : null;
  }

  /** Set the timer for where the person is. Ten seconds at a finish lasts three minutes: each tick
   * comes back through here. */
  private pace(): void {
    if (!this.running) return;
    const place = this.place();
    const every =
      place.at === "finish" &&
      this.deps.now() - Date.parse(place.completedAt) < FAST_FOR_MS
        ? FAST_MS
        : SLOW_MS;
    if (every === this.every) return;
    this.stopMoments?.();
    this.every = every;
    this.stopMoments = this.deps.moments(this.ask, every);
  }

  private tell(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

const idsOf = (rooms: readonly AsksOnScreen[]): string[] =>
  rooms.flatMap(({ gameId, asks }) => asks.map((ask) => askId(gameId, ask)));

function ofToast(
  toast: InvitationToast,
  rooms: readonly AskedRoom[],
): readonly AskedRoom[] {
  const ids = "id" in toast ? [toast.id] : toast.ids;
  return rooms.filter((room) => ids.includes(room.gameId));
}

function ofOtherCrews(
  list: Invitations,
  left: ReadonlySet<string>,
): Invitations {
  if (left.size === 0) return list;
  const other = (row: { readonly crew: { readonly crewId: string } }) =>
    !left.has(row.crew.crewId);
  return {
    waiting: list.waiting.filter(other),
    passed: list.passed.filter(other),
    ended: list.ended.filter(other),
    notices: list.notices.filter(other),
  };
}

/** Whether something in the list is waiting for the page to be still before it is drawn. */
function heldBack(
  list: Invitations,
  placement: Placement,
  done: ReadonlySet<string>,
): boolean {
  const drawn = new Set([
    ...(placement.band?.groups ?? []).flatMap((group) =>
      group.cards.map((card) => card.id),
    ),
    ...placement.notices,
  ]);
  const { waiting, ended, notices } = toPlace(list);
  return [...waiting, ...ended, ...notices].some(
    ({ id }) => !drawn.has(id) && !done.has(id),
  );
}
