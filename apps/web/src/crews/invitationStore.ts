// One person's invitations while the app is open: the one read behind home, the toast and the count
// (`GET /invitations`, PROTOCOL.md section 12d), when it is asked, and what each answer does. Where
// anything shows is `placeInvitations` (vectors/crews/placement.json) and never decided here: this
// tells it where the person is and what is drawn, and keeps what it says.
import { QUESTION_KEPT_MS, placeInvitations } from "@crossy/protocol";
import type {
  EndedInvitation,
  Invitations,
  InvitationsToPlace,
  JoinedInvitation,
  PassedInvitation,
  Place,
  Placement,
  WaitingInvitation,
} from "@crossy/protocol";
import type { Moment } from "../net/moments";
import type { Answer, CrewsApi } from "./api";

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
}

export interface InvitationStoreDeps {
  readonly api: Pick<
    CrewsApi,
    "invitations" | "joinInvitation" | "mark" | "me"
  >;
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
    return () => {
      this.running = false;
      this.turn += 1;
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

  /** Where the person is when no screen says: an ordinary page, or one that is a board. */
  readonly on = (base: "elsewhere" | "board"): void => {
    if (base === this.base) return;
    this.base = base;
    this.moved();
  };

  /** Ask the server now. What comes back is shown unless something has been answered since. */
  readonly ask = (): void => {
    if (!this.running) return;
    const mine = ++this.turn;
    this.pace();
    void this.deps.api.invitations(this.tag).then((answer) => {
      if (mine !== this.turn || !answer.ok) return;
      if (answer.value === null) return this.settle();
      this.tag = answer.value.tag;
      this.show(answer.value.list);
    });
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
    const answer = await this.deps.api.joinInvitation(id);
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
    const answer = await this.deps.api.me(
      notice.crew.crewId,
      keepShowing ? { invitations: "on" } : { seen: notice.kind },
    );
    this.tag = null;
    this.ask();
    return answer;
  };

  private async answer(
    id: string,
    mark: "passed" | "waiting",
    change: (list: Invitations) => Invitations,
  ): Promise<Answer<true>> {
    this.turn += 1;
    if (this.list !== null) this.show(change(this.list));
    const answer = await this.deps.api.mark(id, mark);
    // Right or wrong, the server has the last word.
    this.tag = null;
    this.ask();
    return answer;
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
      this.view = { ...this.view, placement: null };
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
    this.view = { list, placement, rows };
    if (this.undone !== null && placement.arrives?.ids.includes(this.undone))
      this.undone = null;
    this.seen(placement.aside);
    for (const id of placement.told) this.markOnce(id, "told");
    this.hold(place.at === "home" && heldBack(list, placement, this.done));
    this.tell();
  }

  private seen(ids: readonly string[]): void {
    for (const id of ids) this.markOnce(id, "aside");
  }
  private markOnce(id: string, mark: "aside" | "told"): void {
    const key = `${mark}:${id}`;
    if (this.marked.has(key)) return;
    this.marked.add(key);
    void this.deps.api.mark(id, mark).then((answer) => {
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
