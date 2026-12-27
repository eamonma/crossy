// The menu of a held clue (design/solve/ASKING.md A1, A3, A5, A6, A7): the clue opened up. It opens over
// the words that were held, which stay where they were: its name comes out above them and people below,
// their faces in the gutter the clue's number stood in and their names in line with its words. Those who
// can be reached at once are the first row, everybody else of the room is a face and a whole name, and the
// reader's crews are one step further in, on the same paper.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Crew } from "@crossy/protocol";
import { CrewGlyph } from "../crews/CrewGlyph";
import type { Clue } from "../domain/types";
import { useEdgeFade } from "@/components/ui/edge-fade";
import { ClueText } from "../ui/ClueText";
import type { StackMember } from "../ui/primitives";
import { SelfSquare } from "../ui/roomFaces";
import { useTheme } from "../ui/useTheme";
import { AskFace } from "./AskFaces";
import { menuPlace } from "./menuPlace";
import type { Askable, WhoToAsk } from "./people";
import type { HeldClue } from "./useCluePress";
import { clueName } from "./words";

const A = Copy.asking;
/** Faces on the first row, of those a call would reach. */
const HERE_SHOWN = 4;
/** How far a press that opened the menu goes before its lift is a choice, as in any menu. */
const DRAGGED_PX = 10;

export interface ClueMenuProps {
  /** What was held. Kept while the menu leaves. */
  readonly held: HeldClue | null;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly who: WhoToAsk;
  /** The reader, whose square is the face of a call. */
  readonly self: StackMember | undefined;
  /** A crew of the reader's, whose table marks the way to them all. */
  readonly crew: Pick<Crew, "people"> | undefined;
  /** The reader's cursor is on this clue. */
  readonly current: (clue: Clue) => boolean;
  /** The call rests, with its button (FLARE.md F5). */
  readonly resting: boolean;
  readonly onEveryone: (held: HeldClue) => void;
  readonly onAsk: (person: Askable, held: HeldClue) => void;
  /** Give the board the keyboard back. */
  readonly focusBoard: () => void;
}

export function ClueMenu(props: ClueMenuProps) {
  const { held } = props;
  const opened = useRef(0);
  const last = useRef<HeldClue | null>(null);
  if (held !== last.current) {
    last.current = held;
    opened.current += 1;
  }
  return held === null ? null : (
    <Opened key={opened.current} {...props} held={held} />
  );
}

/** The press that opened the menu may end over a row of it, and that is not a choice. It is over once it has
 * let go, moved off to choose, or been followed by another press or a key. */
function useSettled(already: boolean) {
  const settled = useRef(already);
  useEffect(() => {
    let from: PointerEvent | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (): void => {
      settled.current = true;
    };
    const moved = (e: PointerEvent): void => {
      from ??= e;
      const { clientX, clientY } = from;
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) > DRAGGED_PX)
        settle();
    };
    // After the lift itself has been heard by whatever it was over.
    const lifted = (): void => {
      timer = setTimeout(settle, 0);
    };
    window.addEventListener("pointermove", moved, true);
    window.addEventListener("pointerup", lifted, true);
    window.addEventListener("pointerdown", settle, true);
    window.addEventListener("keydown", settle, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", moved, true);
      window.removeEventListener("pointerup", lifted, true);
      window.removeEventListener("pointerdown", settle, true);
      window.removeEventListener("keydown", settle, true);
    };
  }, []);
  return settled;
}

function Opened({
  held,
  open,
  onClose,
  who,
  self,
  crew,
  current,
  resting,
  onEveryone,
  onAsk,
  focusBoard,
}: ClueMenuProps & { held: HeldClue }) {
  const isDark = useTheme().theme === "dark";
  const [page, setPage] = useState<"room" | "crews">("room");
  const [place] = useState(() => menuPlace(held));
  const settled = useSettled(held.by === "key");
  const list = useRef<HTMLDivElement>(null);
  const label = clueName(held.clue);
  const touch = held.by === "touch";
  const face = touch ? 30 : 22;

  // The keyboard goes to the first row when a key opened the menu, and to the first of a page turned to.
  const turned = useRef(false);
  useLayoutEffect(() => {
    if (!turned.current && held.by !== "key") return;
    const frame = requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(
          turned.current && page === "crews"
            ? "[data-person]"
            : turned.current
              ? "[data-crews]"
              : '[role="menuitem"]:not([aria-disabled="true"])',
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [page, held.by]);
  const turnTo = (to: "room" | "crews"): void => {
    turned.current = true;
    setPage(to);
  };
  useEffect(() => {
    if (open && touch && "vibrate" in navigator) navigator.vibrate(10);
  }, [open, touch]);

  const choose = (run: () => void) => (e: Event) => {
    if (!settled.current) e.preventDefault();
    else run();
  };
  const people = page === "room" ? who.room : who.crews;
  return (
    // Not modal under a mouse, so a right click on another clue opens that one at once. A finger's next
    // press puts the menu away and does nothing else.
    <DropdownMenu
      open={open}
      modal={touch}
      onOpenChange={(next) => !next && onClose()}
    >
      <DropdownMenuTrigger asChild>
        <span
          className="clue-menu-point"
          style={{ left: place.x, top: place.y }}
        />
      </DropdownMenuTrigger>
      {touch && open && <div className="clue-menu-scrim" aria-hidden />}
      <DropdownMenuContent
        data-clue-menu={held.on}
        data-by={held.by}
        data-current={current(held.clue) || undefined}
        // Beside a point at the held words, so near the foot of the window it slides up and is not cut.
        side="right"
        align="start"
        sideOffset={0}
        collisionPadding={8}
        style={
          {
            width: place.width,
            "--gutter": `${place.gutter}px`,
            "--words": `${place.words}px`,
          } as CSSProperties
        }
        aria-label={A.menu.ask({ label })}
        onContextMenu={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (page === "room") return;
          e.preventDefault();
          turnTo("room");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" && page === "crews") turnTo("room");
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Another clue's menu has opened in this one's place, and the keyboard is its.
          if (document.querySelector("[data-clue-menu][data-state=open]"))
            return;
          if (
            held.on === "row" &&
            held.by !== "pointer" &&
            held.element.isConnected
          )
            held.element.focus({ preventScroll: true });
          else focusBoard();
        }}
      >
        <div className="clue-menu-head">
          <p className="clue-menu-name">
            {page === "room" ? label : A.menu.ask({ label })}
          </p>
          <p className="clue-menu-words">
            <ClueText clue={held.clue} />
          </p>
        </div>
        <div ref={list} key={page} className="clue-menu-list" data-page={page}>
          {page === "crews" && (
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                turnTo("room");
              }}
            >
              <span className="clue-menu-face">
                <ChevronLeftIcon aria-hidden />
              </span>
              {Copy.room.back}
            </DropdownMenuItem>
          )}
          {page === "room" && who.here.length > 0 && (
            <DropdownMenuItem
              disabled={resting}
              onSelect={choose(() => onEveryone(held))}
            >
              <span className="clue-menu-face">
                {self !== undefined && (
                  <SelfSquare
                    member={self}
                    isDark={isDark}
                    size={touch ? "lg" : "sm"}
                  />
                )}
              </span>
              <span className="clue-menu-label">
                {A.menu.everyone}
                {resting && (
                  <span className="clue-menu-note">
                    {Copy.room.flare.resting}
                  </span>
                )}
              </span>
              <span className="ask-faces" aria-hidden>
                {who.here.slice(0, HERE_SHOWN).map((person) => (
                  <span key={person.userId}>
                    <AskFace person={person} px={touch ? 22 : 18} />
                  </span>
                ))}
                {who.here.length > HERE_SHOWN && (
                  <span className="ask-faces-more">
                    {Copy.room.overflow({
                      count: who.here.length - HERE_SHOWN,
                    })}
                  </span>
                )}
              </span>
            </DropdownMenuItem>
          )}
          {people.length > 0 && (
            <>
              {page === "room" && (
                <p className="clue-menu-heading">{A.menu.people}</p>
              )}
              <People
                people={people}
                px={face}
                label={label}
                onSelect={(person) => choose(() => onAsk(person, held))}
              />
            </>
          )}
          {page === "room" && who.crews.length > 0 && (
            <DropdownMenuItem
              data-crews
              onSelect={(e) => {
                e.preventDefault();
                choose(() => turnTo("crews"))(e);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") turnTo("crews");
              }}
            >
              <span className="clue-menu-face">
                {crew !== undefined && (
                  <CrewGlyph people={crew.people} you={self?.userId ?? null} />
                )}
              </span>
              <span className="clue-menu-label">{A.menu.crews}</span>
              <ChevronRightIcon aria-hidden />
            </DropdownMenuItem>
          )}
          {page === "crews" && <p className="clue-menu-foot">{A.crews.note}</p>}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The part that scrolls when there are many: what comes before and after them is always in reach. */
function People({
  people,
  px,
  label,
  onSelect,
}: {
  people: readonly Askable[];
  px: number;
  label: string;
  onSelect: (person: Askable) => (e: Event) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEdgeFade(list);
  return (
    <ul ref={list} role="group" className="clue-menu-people edge-fade">
      {people.map((person) => (
        <li key={person.userId} role="none">
          <DropdownMenuItem
            data-person
            textValue={person.name}
            aria-label={A.menu.person({ name: person.name, label })}
            onSelect={onSelect(person)}
          >
            <span className="clue-menu-face">
              <AskFace person={person} px={px} />
            </span>
            <span className="clue-menu-label">{person.name}</span>
          </DropdownMenuItem>
        </li>
      ))}
    </ul>
  );
}
