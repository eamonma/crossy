// A waiting room on the page, in the room's own frame (LiveApp.tsx): the same bar, line, stage and rail,
// so that when the clues come the board has not moved. The words stand on a stage until there is a
// pattern, since a board with nothing on it is no picture of anything. Everything here is what
// `waitScreen` says of a `SlopWait`, and no part of it could show a letter (INV-6).
import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { assignRoomColors, waitScreen } from "@crossy/protocol";
import type { SlopPerson, SlopWait, WaitScreen } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { computeLayout } from "../domain/layout";
import { ReactionTray, TRAY_ROW } from "../reactions/ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { CopyButton } from "../ui/CopyButton";
import { TOOLBAR_ROW } from "../ui/GameToolbar";
import { identityColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { Face, SelfSquare } from "../ui/roomFaces";
import { useTheme } from "../ui/useTheme";
import { onBoardWidth } from "./act";
import type { Act } from "./act";
import { KeepWords } from "./AskForm";
import { Mascot } from "./Mascot";
import { blocksIn, PatternBoard } from "./PatternBoard";
import type { Played } from "./patterns";
import {
  fullName,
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
}) {
  const { ask } = wait;
  const yours = wait.host === you;
  const screen = waitScreen(ask, wait.gameId, yours);
  // The pattern is shown a moment after it is known: the last ones tried are played first.
  const settled = screen.stage === "pattern" && played.settled;
  const board = screen.stage === "tries" || screen.stage === "pattern";
  const line: WaitScreen["line"] =
    screen.stage === "pattern" && !settled ? "placing" : screen.line;
  const picking = actions !== null && settled && screen.may.includes("start");
  const over = isOver(line);
  const doing = sayLine(line, { wait, yours, tryNumber: played.n });
  const time = long
    ? W.long
    : ask.usuallySeconds !== null && !settled && !over && line !== "ahead"
      ? W.usual({ time: sayUsual(ask.usuallySeconds) })
      : null;
  const ready = line === "ready";
  const aside = ready || over ? null : settled ? (long ? W.long : doing) : time;
  const members = useMembers(wait);
  const isDark = useTheme().theme === "dark";

  return (
    <main
      className="slop-room h-full md:p-3 md:pl-0 flex flex-col overflow-hidden bg-background"
      data-testid="waiting-room"
      data-line={line}
      data-stage={board ? "board" : "words"}
      data-settled={settled || undefined}
      data-writing={form !== undefined || undefined}
      style={keys ? undefined : ({ "--keys-block": "0px" } as CSSProperties)}
      inert={actions === null}
    >
      <div className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm">
        <header className={TOOLBAR_ROW}>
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
          <div className="ph-no-capture flex min-w-0 items-baseline gap-2">
            <span className="truncate text-ui font-medium text-text">
              {ask.title === null ? W.title : typeset(ask.title)}
            </span>
            {ask.title !== null && (
              <span className="hidden shrink-0 text-ui text-text-muted sm:inline">
                {W.byline({ name: fullName(wait) })}
              </span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <Faces members={members} you={you} isDark={isDark} />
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
        {banner}
        {/* The clue's own band, at its own heights on a desk and on a phone (ui/Clues.tsx). */}
        <div className="slop-band">
          <p>{offline ? W.offline : picking ? W.pick : doing}</p>
          {aside !== null && !offline && <p className="slop-aside">{aside}</p>}
        </div>
        <div className="slop-body">
          <div
            className="slop-stage board-stage"
            style={
              {
                "--board-cols": ask.size,
                "--board-aspect": "1 / 1",
              } as CSSProperties
            }
          >
            <div
              className="board-fit board-scroll relative"
              style={{ aspectRatio: "1 / 1" }}
            >
              {board ? (
                <>
                  <PatternBoard
                    size={ask.size}
                    blocks={played.blocks}
                    mask={settled ? ask.mask : null}
                    picked={
                      settled
                        ? wait.people.flatMap((person) =>
                            person.start === null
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
                    onPick={picking ? actions.pick : null}
                  />
                  <OverBoard act={act} size={ask.size} still={still} />
                </>
              ) : (
                <Bill
                  wait={wait}
                  screen={screen}
                  act={act}
                  still={still}
                  reading={!over && ask.title === null}
                />
              )}
            </div>
            {/* The row the room has under its board, so the board stands where it will stand. */}
            <div className={cn(TRAY_ROW, "invisible hidden md:flex")} inert>
              <ReactionTray
                options={DEFAULT_RESOLVED_REACTION_SET.options}
                onReact={() => {}}
                disabled
              />
            </div>
          </div>
          <section className="slop-wall slop-panel">
            {form ?? (
              <>
                <About wait={wait} line={line} yours={yours} board={board} />
                {aside !== null && !offline && (
                  <p className="slop-aside-below">{aside}</p>
                )}
                <div className="slop-side">
                  {act.on === "panel" && (
                    <Mascot pose={act.pose} still={still} />
                  )}
                </div>
                <People wait={wait} you={you} members={members} dark={isDark} />
                {notice !== null && (
                  <p className="slop-notice" role="alert">
                    {notice}
                  </p>
                )}
                {actions !== null && (
                  <Presses
                    wait={wait}
                    screen={screen}
                    settled={settled}
                    actions={actions}
                  />
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

/** Everyone here as the room will draw them, each in the colour the room will give them. */
function useMembers(wait: SlopWait): ReadonlyMap<string, StackMember> {
  // Their order is the order they are seated in, which is all the rule for colours looks at.
  const colors = assignRoomColors(
    wait.people.map(({ userId }, i) => ({
      userId,
      joinedAt: String(i).padStart(4, "0"),
    })),
  );
  return new Map(
    wait.people.map((person) => {
      const name = person.name?.trim() || Copy.crews.someone;
      return [
        person.userId,
        {
          userId: person.userId,
          name,
          initial: name.charAt(0),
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
  members: ReadonlyMap<string, StackMember>;
  you: string;
  isDark: boolean;
}) {
  const others = [...members.values()].filter((m) => m.userId !== you);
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
  const { words } = wait.ask;
  const text =
    screen.stage === "words" && words !== null
      ? typeset(words)
      : screen.stage === "note"
        ? S.line.kept
        : S.line.asked({ name: hostName(wait) });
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
}: {
  act: Act;
  size: number;
  still: boolean;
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
          <Mascot pose={act.pose} flip={act.flip ?? false} still={still} />
        </div>
      </div>
    </div>
  );
}

/** What the puzzle is, as far as anyone may know. */
function About({
  wait,
  line,
  yours,
  board,
}: {
  wait: SlopWait;
  line: WaitScreen["line"];
  yours: boolean;
  /** The words have left the stage. */
  board: boolean;
}) {
  const { title, idea, turned, words } = wait.ask;
  if (isOver(line))
    return <p className="slop-lead">{sayOver(line, wait, yours)}</p>;
  if (title === null) return null;
  return (
    // The title comes in once, when it is known.
    <div className="slop-about ph-no-capture" key={title}>
      <h1>{typeset(title)}</h1>
      <p>{turned === null ? idea : W.turned({ line: turned })}</p>
      {board && words !== null && <q>{typeset(words)}</q>}
    </div>
  );
}

function People({
  wait,
  you,
  members,
  dark,
}: {
  wait: SlopWait;
  you: string;
  members: ReadonlyMap<string, StackMember>;
  dark: boolean;
}) {
  return (
    <div className="slop-people">
      <ul aria-label={W.title}>
        {wait.people.map((person) => {
          const member = members.get(person.userId)!;
          const self = person.userId === you;
          return (
            <li
              key={person.userId}
              data-away={!person.here || undefined}
              data-just-here={
                (person.here && person.start === null) || undefined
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
              <span>{whereabouts(person, wait)}</span>
            </li>
          );
        })}
      </ul>
      {wait.people.length === 1 && <p>{W.alone}</p>}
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
  screen,
  settled,
  actions,
}: {
  wait: SlopWait;
  screen: WaitScreen;
  settled: boolean;
  actions: WaitActions;
}) {
  const { may, line } = screen;
  const again = may.includes("again");
  const keep = may.includes("keepWords") || may.includes("showWords");
  const kept = wait.ask.wordsPrivate;
  return (
    <div className="slop-presses">
      {keep && (
        <KeepWords
          on={kept}
          onChange={actions.keepWords}
          note={
            kept && wait.ask.namesSomeone
              ? W.namesSomeone
              : kept
                ? S.ask.keepOn
                : S.ask.keepOff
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
