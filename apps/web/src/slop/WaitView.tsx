// A waiting room on the page, in the room's own frame (LiveApp.tsx): the same bar, line, stage and rail,
// so that when the clues come the board has not moved. The words stand on a stage until there is a
// pattern, since a board with nothing on it is no picture of anything. Everything here is what
// `waitScreen` says of a `SlopWait`, and no part of it could show a letter (INV-6).
//
// A look (looks/look.ts) fills the places round all of this with art and changes none of it: the bar, the
// line, the board, who is here and the presses are the same elements with a look on and without.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import {
  assignRoomColors,
  waitScreen,
  initialOf,
  wholeName,
} from "@crossy/protocol";
import type {
  CrewBrief,
  SlopPerson,
  SlopWait,
  WaitScreen,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { crewChairs } from "../crews/chairs";
import { CrewTable } from "../crews/CrewTable";
import { computeLayout } from "../domain/layout";
import { CopyButton } from "../ui/CopyButton";
import { TOOLBAR_ROW } from "../ui/GameToolbar";
import { identityColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { Face, SelfSquare } from "../ui/roomFaces";
import { useTheme } from "../ui/useTheme";
import { onBoardWidth } from "./act";
import type { Act } from "./act";
import { ShowPrompt } from "./ShowPrompt";
import { BoardPlace, RoomFrame } from "./BoardPlace";
import { Art } from "./looks/Art";
import type { Look, RoomShown, Scene } from "./looks/look";
import { dealOf } from "./looks/pick";
import { scenesFrom, stepOf } from "./looks/scenes";
import { Mascot } from "./Mascot";
import { blocksIn, PatternBoard } from "./PatternBoard";
import type { Played } from "./patterns";
import { SnakeBoard } from "./snake/SnakeBoard";
import type { Facts, Table } from "./snake/table";
import {
  crewOf,
  hostName,
  isOver,
  nameOf,
  sayLine,
  sayOver,
  sayUsual,
  typeset,
} from "./say";

const S = Copy.slop;
const W = S.wait;

/** What this person can do here. */
export interface WaitActions {
  readonly pick: (cell: number) => void;
  readonly leave: () => void;
  readonly change: () => void;
  readonly stop: () => void;
  readonly sameWords: () => void;
  readonly keepWords: (on: boolean) => void;
  /** Something was pressed and there is no answer yet. */
  readonly busy: boolean;
}

/** Snake, on the pattern while the clues are written. */
export interface Play {
  readonly table: Table;
  /** Put away, it is as it was left. */
  readonly on: boolean;
  readonly toggle: (on: boolean) => void;
  /** The snake has stood where it stopped, and goes. */
  readonly leaving?: boolean;
}
const NOTHING = { subscribe: () => () => {}, getSnapshot: () => null };
/** Whether there is a finger rather than a keyboard. */
const byTouch = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(pointer: coarse)").matches;

/** The art of a waiting room, and how far it has come. */
export interface Dress {
  readonly look: Look;
  /** What has been on so far. Without any, only what is on now. */
  readonly scenes?: readonly Scene[];
  /** On its way out once the puzzle is ready, and then gone, with the room left as it was. */
  readonly art?: "up" | "leaving" | "gone";
  readonly broke?: () => void;
  /** How tall the slab was, in points, for the room as it is handed over: it stands as it stood. */
  readonly tall?: number;
}

export function WaitView({
  wait,
  you,
  played,
  act,
  offline = false,
  long = false,
  still = false,
  banner,
  keys = true,
  form,
  notice = null,
  actions,
  dress = null,
  play = null,
}: {
  wait: SlopWait;
  you: string;
  played: Played;
  act: Act;
  offline?: boolean;
  /** Longer than puzzles usually take. */
  long?: boolean;
  still?: boolean;
  /** Over the board, where the room has a guest's line. */
  banner?: ReactNode;
  /** This person will have a keyboard in the room, which a phone's board leaves space for. */
  keys?: boolean;
  /** The words, being changed. */
  form?: ReactNode;
  /** Why the last press came to nothing. */
  notice?: string | null;
  /** Null once the puzzle is ready: there is nothing left to press. */
  actions: WaitActions | null;
  dress?: Dress | null;
  play?: Play | null;
}) {
  const { ask } = wait;
  const yours = wait.host === you;
  const screen = waitScreen(ask, wait.gameId, yours);
  // The pattern is shown a moment after it is known: the last ones tried are played first.
  const settled = screen.stage === "pattern" && played.settled;
  const board = screen.stage === "tries" || screen.stage === "pattern";
  const line: WaitScreen["line"] =
    screen.stage === "pattern" && !settled ? "placing" : screen.line;
  // The snake has the board and the arrow keys until it is put away. A square can be pressed under it.
  const playing = play !== null && play.on && settled;
  const { subscribe, getSnapshot } = play?.table ?? NOTHING;
  const game = useSyncExternalStore<Facts | null>(subscribe, getSnapshot);
  const mayPick = actions !== null && settled && screen.may.includes("start");
  const picking = mayPick && !playing;
  const over = isOver(line);
  const doing = sayLine(line, { wait, yours, tryNumber: played.n });
  const time = long
    ? W.long
    : ask.usuallySeconds !== null && !settled && !over && line !== "ahead"
      ? W.usual({ time: sayUsual(ask.usuallySeconds) })
      : null;
  const ready = line === "ready";
  const how =
    playing && game?.moved !== true
      ? byTouch()
        ? S.snake.touch
        : S.snake.keys
      : null;
  const aside =
    ready || over
      ? null
      : playing
        ? (how ?? (long ? W.long : null))
        : settled
          ? long
            ? W.long
            : doing
          : time;
  // One person's crew is no company to draw.
  const crew = (wait.crew?.people.length ?? 0) > 1 ? wait.crew : null;
  const members = useMembers(wait);
  const isDark = useTheme().theme === "dark";

  const art = dress?.art ?? "up";
  const look = art === "gone" ? null : (dress?.look ?? null);
  const deal = dealOf(ask.askId);
  const shown: RoomShown = {
    deal,
    step: stepOf(line),
    scenes: dress?.scenes ?? scenesFrom(stepOf(line)),
    board,
    settled,
    // Kept words are for one reader's eyes, and theirs may not be the only ones on the screen. Nor does a
    // look make a show of words that came to nothing, some of which Slop would not take.
    words:
      ask.words === null || ask.wordsPrivate || over
        ? null
        : typeset(ask.words),
    kept: ask.wordsPrivate,
    act: { on: act.on, pose: act.pose },
    still,
    leaving: art === "leaving",
  };
  // The presses go when the puzzle is ready, and the slab keeps the height it had, so the art over it takes
  // its bow where it stood.
  const slab = useRef<HTMLDivElement>(null);
  const tall = useRef(dress?.tall ?? 0);
  const pressing = actions !== null;
  useLayoutEffect(() => {
    const { current } = slab;
    if (current === null || dress === null) return;
    if (pressing) current.style.minHeight = "";
    else if (tall.current > 0) current.style.minHeight = `${tall.current}px`;
    tall.current = current.offsetHeight;
  });

  const broke = dress?.broke ?? (() => {});
  /** What a look has for one place, or nothing. */
  const place = (at: keyof Look["room"]): ReactNode => {
    const Piece = look?.room[at];
    return (
      Piece !== undefined && (
        <Art at={at.toLowerCase()} broke={broke}>
          <Piece {...shown} />
        </Art>
      )
    );
  };

  return (
    <main
      className="slop-room h-full md:p-3 md:pl-0 flex flex-col overflow-hidden bg-background"
      data-testid="waiting-room"
      data-line={line}
      data-stage={board ? "board" : "words"}
      data-settled={settled || undefined}
      data-playing={(playing && !ready) || undefined}
      data-writing={form !== undefined || undefined}
      data-dressed={dress !== null ? art : undefined}
      data-still={still || undefined}
      style={keys ? undefined : ({ "--keys-block": "0px" } as CSSProperties)}
      inert={actions === null}
    >
      {place("Ground")}
      <div className="slop-walls relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm">
        <header className={TOOLBAR_ROW}>
          {/* Two parts, which a look sets on its art (looks/looks.css). What is in them stands where the
              room's toolbar will have it. */}
          <div className="slop-tag ph-no-capture">
            <span className="slop-reach">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={actions?.leave}
                aria-label={W.back}
              >
                <ChevronLeftIcon />
              </Button>
            </span>
            <div
              className={cn(
                "flex min-w-0 items-baseline gap-2",
                // On a picture the arrow stands alone until there is a title.
                ask.title === null && dress !== null && "md:sr-only",
              )}
            >
              <span className="truncate text-ui font-medium text-text">
                {ask.title === null ? W.title : typeset(ask.title)}
              </span>
              {ask.title !== null && (
                <span className="hidden shrink-0 text-ui text-text-muted sm:inline">
                  {W.byline({ name: hostName(wait) })}
                </span>
              )}
            </div>
          </div>
          <div className="slop-tag">
            <Faces
              members={wait.people.map(({ userId }) => members.get(userId)!)}
              you={you}
              isDark={isDark}
            />
            <span className="slop-reach">
              <CopyButton
                size="sm"
                label={W.copyLink}
                copiedLabel={W.linkCopied}
                resolve={() => wait.link}
              />
            </span>
          </div>
        </header>
        {Boolean(banner) && <div className="slop-guest">{banner}</div>}
        <RoomFrame size={ask.size} typed={keys}>
          <BoardPlace
            size={ask.size}
            line={offline ? W.offline : picking ? W.pick : doing}
            under={offline ? null : aside}
          >
            {place("Frame")}
            {board ? (
              <div className="slop-board">
                <PatternBoard
                  size={ask.size}
                  blocks={played.blocks}
                  mask={settled ? ask.mask : null}
                  playing={playing}
                  picked={
                    settled
                      ? wait.people.flatMap((person) =>
                          person.start === null ||
                          // The snake is on it.
                          (playing && person.userId === you)
                            ? []
                            : [
                                {
                                  cell: person.start,
                                  yours: person.userId === you,
                                  color: identityColor(
                                    members.get(person.userId)!.color,
                                    isDark,
                                  ),
                                },
                              ],
                        )
                      : []
                  }
                  onPick={
                    !mayPick
                      ? null
                      : playing
                        ? (cell) => {
                            if (play.table.press(cell)) actions.pick(cell);
                          }
                        : actions.pick
                  }
                />
                {playing && (
                  <SnakeBoard
                    table={play.table}
                    color={identityColor(members.get(you)!.color, isDark)}
                    leaving={play.leaving === true}
                  />
                )}
                {!settled && (
                  <OverBoard
                    act={act}
                    size={ask.size}
                    still={still}
                    deal={deal}
                    Him={look?.Him}
                    broke={broke}
                  />
                )}
              </div>
            ) : look !== null ? (
              place("Words")
            ) : (
              <Bill
                wait={wait}
                screen={screen}
                act={act}
                still={still}
                reading={!over && ask.title === null}
              />
            )}
          </BoardPlace>
          <section
            data-place="beyond"
            className={cn("slop-panel", dress === null && "slop-wall")}
          >
            {place("Window")}
            <div ref={slab} className="slop-slab">
              {place("Beside")}
              {form ?? (
                <>
                  <About
                    wait={wait}
                    screen={screen}
                    line={line}
                    yours={yours}
                    board={board}
                    dressed={dress !== null}
                  />
                  {aside !== null && !offline && (
                    <p className="slop-aside-below">{aside}</p>
                  )}
                  {dress === null && (
                    <div className="slop-side">
                      {act.on === "panel" && crew === null && (
                        <Mascot pose={act.pose} still={still} />
                      )}
                    </div>
                  )}
                  <People
                    wait={wait}
                    you={you}
                    members={members}
                    dark={isDark}
                    snake={playing && game?.moved === true ? game.best : null}
                    crew={crew}
                    middle={
                      act.on === "panel" && (
                        <Mascot pose={act.pose} still={still} />
                      )
                    }
                  />
                  {notice !== null && (
                    <p className="slop-notice" role="alert">
                      {notice}
                    </p>
                  )}
                  {actions !== null && (
                    <Presses
                      wait={wait}
                      you={you}
                      screen={screen}
                      settled={settled}
                      actions={actions}
                      play={settled ? play : null}
                    />
                  )}
                </>
              )}
            </div>
          </section>
        </RoomFrame>
      </div>
      {place("Foot")}
    </main>
  );
}

/** The crew's people who have not been in the waiting room. It says nothing of why: whether they were
 * asked, or muted the crew, or said Not now is theirs to know (PROTOCOL.md section 12e). */
function toCome(wait: SlopWait): readonly SlopPerson[] {
  const came = new Set(wait.people.map(({ userId }) => userId));
  return (wait.crew?.people ?? [])
    .filter(({ userId }) => !came.has(userId))
    .map(({ userId, name, avatarUrl }) => ({
      userId,
      name,
      avatarUrl,
      here: false,
      start: null,
    }));
}

/** Everyone here, and the rest of the crew, as the room will draw them, each in the colour the room will
 * give them. */
function useMembers(wait: SlopWait): ReadonlyMap<string, StackMember> {
  const people = [...wait.people, ...toCome(wait)];
  // Their order is the order they are seated in, which with the crew's own colours is all the rule for
  // colours looks at.
  const colors = assignRoomColors(
    people.map(({ userId }, i) => ({
      userId,
      joinedAt: String(i).padStart(4, "0"),
    })),
    Object.fromEntries(
      (wait.crew?.people ?? []).map(({ userId, slot }) => [userId, slot]),
    ),
  );
  return new Map(
    people.map((person) => {
      const name = wholeName(person.name) ?? Copy.common.someone;
      return [
        person.userId,
        {
          userId: person.userId,
          name,
          initial: initialOf(name),
          avatarUrl: person.avatarUrl,
          color: colors.get(person.userId)!,
          connected: person.here,
          role: "solver",
        } satisfies StackMember,
      ];
    }),
  );
}

/** The most faces in the bar. Everyone is in the list. */
const FACES = 4;

function Faces({
  members,
  you,
  isDark,
}: {
  members: readonly StackMember[];
  you: string;
  isDark: boolean;
}) {
  const others = members.filter((m) => m.userId !== you);
  if (others.length === 0) return null;
  return (
    // The list beside the board says who they are.
    <span aria-hidden className="ph-no-capture hidden -space-x-1 sm:flex">
      {others.slice(0, FACES).map((member) => (
        <Face key={member.userId} member={member} isDark={isDark} ring />
      ))}
    </span>
  );
}

/** What stands on the stage until there is a board: the words, or why they are not there. */
function sayStage(screen: WaitScreen, wait: SlopWait): string {
  const { words } = wait.ask;
  if (screen.stage === "note") return S.line.kept;
  return words === null
    ? S.line.asked({ name: hostName(wait) })
    : typeset(words);
}

/** Each word is his for this long. */
const WORD_MS = 1_100;

/** The words, as large as they fit, where the board is about to be. He reads along. */
function Bill({
  wait,
  screen,
  act,
  still,
  reading,
}: {
  wait: SlopWait;
  screen: WaitScreen;
  act: Act;
  still: boolean;
  reading: boolean;
}) {
  const text = sayStage(screen, wait);
  const each = text.split(" ");
  const lit = reading && !still && screen.stage === "words";
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!lit) return;
    const timer = setInterval(() => setAt((n) => n + 1), WORD_MS);
    return () => clearInterval(timer);
  }, [lit]);
  const length = [...text].length;
  return (
    <div
      className="slop-wall slop-bill ph-no-capture"
      data-length={
        length < 14 ? "s" : length < 28 ? "m" : length < 52 ? "l" : "xl"
      }
      data-reading={lit || undefined}
    >
      <p>
        {each.map((word, i) => (
          <span key={i} data-lit={i === at % each.length || undefined}>
            {word}{" "}
          </span>
        ))}
      </p>
      <Mascot pose={act.pose} still={still} />
    </div>
  );
}

/** Him over the board, in shares of the board. He takes no press: it goes to the square under him. */
function OverBoard({
  act,
  size,
  still,
  deal,
  Him,
  broke,
}: {
  act: Act;
  size: number;
  still: boolean;
  deal: number;
  /** As the look has him. */
  Him: Look["Him"] | undefined;
  broke: () => void;
}) {
  if (act.on !== "board") return null;
  return (
    <div className="slop-over">
      <div
        style={{
          transform: `translate(${(act.x ?? 0) * 100}%, ${(act.y ?? 0) * 100}%)`,
        }}
      >
        <div style={{ width: `${onBoardWidth(size) * 100}%` }}>
          {Him === undefined ? (
            <Mascot pose={act.pose} flip={act.flip ?? false} still={still} />
          ) : (
            <Art at="him" broke={broke}>
              <Him
                deal={deal}
                pose={act.pose}
                flip={act.flip ?? false}
                still={still}
              />
            </Art>
          )}
        </div>
      </div>
    </div>
  );
}

/** What the puzzle is, as far as anyone may know. */
function About({
  wait,
  screen,
  line,
  yours,
  board,
  dressed,
}: {
  wait: SlopWait;
  screen: WaitScreen;
  line: WaitScreen["line"];
  yours: boolean;
  /** The words have left the stage. */
  board: boolean;
  /** There is art on the stage where the words would be, so they are read here. */
  dressed: boolean;
}) {
  const { title, idea, turned, words } = wait.ask;
  const over = isOver(line);
  const lead = over ? sayOver(line, wait, yours) : null;
  if (over && !dressed)
    return lead === null ? null : <p className="slop-lead">{lead}</p>;
  if (over || (title === null && dressed)) {
    const said = sayStage(screen, wait);
    return (
      <div className="slop-about ph-no-capture">
        {lead !== null && <p className="slop-lead">{lead}</p>}
        {screen.stage !== "note" && words !== null ? (
          <q>{said}</q>
        ) : (
          <p>{said}</p>
        )}
      </div>
    );
  }
  if (title === null) return null;
  return (
    // The title comes in once, when it is known.
    <div className="slop-about ph-no-capture" key={title}>
      <h1>{typeset(title)}</h1>
      <p>{turned === null ? idea : W.turned({ line: turned })}</p>
      {(board || dressed) && words !== null && <q>{typeset(words)}</q>}
    </div>
  );
}

function People({
  wait,
  you,
  members,
  dark,
  snake,
  crew,
  middle,
}: {
  wait: SlopWait;
  you: string;
  members: ReadonlyMap<string, StackMember>;
  dark: boolean;
  /** How long your snake has been, once you have steered it. Nobody is sent anyone else's. */
  snake: number | null;
  /** Who the puzzle is for, where that is more than one person. */
  crew: CrewBrief | null;
  /** What lies on the crew's table. */
  middle: ReactNode;
}) {
  const here = wait.people.filter((one) => one.here).map((one) => one.userId);
  return (
    <div className="slop-people" data-crew={crew !== null || undefined}>
      {/* The list beside it says who they are. */}
      {crew !== null && (
        <CrewTable
          you={you}
          chairs={crewChairs(crew.people, you, here).map((chair) => ({
            ...chair,
            state: here.includes(chair.id) ? "up" : "back",
          }))}
          middle={middle}
        />
      )}
      {/* On a phone a crew is one row that scrolls sideways, as the crews on home are. */}
      <ul aria-label={W.title} data-strip={crew !== null || undefined}>
        {wait.people.map((person) => {
          const member = members.get(person.userId)!;
          const self = person.userId === you;
          return (
            <li
              key={person.userId}
              data-away={!person.here || undefined}
              data-just-here={
                (person.here &&
                  person.start === null &&
                  !(self && snake !== null)) ||
                undefined
              }
            >
              {self ? (
                <SelfSquare member={member} isDark={dark} />
              ) : (
                <Face member={member} isDark={dark} />
              )}
              <b className="ph-no-capture">
                {self ? Copy.crews.you : nameOf(person)}
              </b>
              <span>
                {self && snake !== null
                  ? S.snake.longest({ count: snake })
                  : whereabouts(person, wait)}
              </span>
            </li>
          );
        })}
        {crew !== null &&
          toCome(wait).map((person) => (
            <li key={person.userId} data-away>
              <Face member={members.get(person.userId)!} isDark={dark} />
              <b className="ph-no-capture">{nameOf(person)}</b>
              <span>{W.notYet}</span>
            </li>
          ))}
      </ul>
      {wait.people.length === 1 && crew === null && <p>{W.alone}</p>}
    </div>
  );
}

function whereabouts(person: SlopPerson, wait: SlopWait): string {
  const { mask, size } = wait.ask;
  if (person.start !== null && mask !== null) {
    const { acrossClues, downClues } = computeLayout(
      size,
      size,
      blocksIn(mask),
    );
    const clue = [...acrossClues, ...downClues].find(({ cells }) =>
      cells.includes(person.start!),
    );
    if (clue !== undefined)
      return W.starting({ number: clue.number, direction: clue.direction });
  }
  return person.here ? W.here : W.away;
}

function Presses({
  wait,
  you,
  screen,
  settled,
  actions,
  play,
}: {
  wait: SlopWait;
  you: string;
  screen: WaitScreen;
  settled: boolean;
  actions: WaitActions;
  play: Play | null;
}) {
  const { may, line } = screen;
  const again = may.includes("again");
  const keep = may.includes("keepWords") || may.includes("showWords");
  const kept = wait.ask.wordsPrivate;
  return (
    <div className="slop-presses">
      {keep && (
        <ShowPrompt
          on={!kept}
          onChange={(on) => actions.keepWords(!on)}
          crew={crewOf(wait, you)}
          note={
            !kept ? null : wait.ask.namesSomeone ? W.namesSomeone : S.ask.keepOn
          }
        />
      )}
      <div className="slop-row">
        {again && (line === "stopped" || line === "unfinished") && (
          <Button
            variant="secondary"
            size="lg"
            disabled={actions.busy}
            onClick={actions.sameWords}
          >
            {W.sameWords}
          </Button>
        )}
        {/* Once the pattern is done the puzzle is nearly there, and only a stop is offered. */}
        {(again || (may.includes("stop") && !settled)) && (
          <Button
            variant="secondary"
            size="lg"
            disabled={actions.busy}
            onClick={actions.change}
          >
            {W.change}
          </Button>
        )}
        {may.includes("stop") && (
          <Button
            // Beside another it steps down.
            variant={settled ? "secondary" : "ghost"}
            size="lg"
            disabled={actions.busy}
            onClick={actions.stop}
          >
            {W.stop}
          </Button>
        )}
        {play !== null && may.includes("start") && (
          <Button
            variant="ghost"
            size="lg"
            onClick={() => play.toggle(!play.on)}
          >
            {play.on ? S.snake.instead : S.snake.play}
          </Button>
        )}
      </div>
      <p className="slop-leave">
        <Button variant="quietLink" onClick={actions.leave}>
          {W.leave}
        </Button>
        {!again && !isOver(line) && <span>{W.leaveNote}</span>}
      </p>
    </div>
  );
}
