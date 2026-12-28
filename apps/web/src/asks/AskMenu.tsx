// The menu of one clue (design/solve/ASKING.md A1, A3, A6, A7): the site's own menu, opened at a square of
// the board, by a right click or a held finger. The clue's name and words head it, then the call to whoever
// is here, everybody else of the room, and the reader's crews one menu further in.
import { useEffect, useRef, useState } from "react";
import type { Crew } from "@crossy/protocol";
import { EyeOpenIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CrewGlyph } from "../crews/CrewGlyph";
import type { Clue } from "../domain/types";
import { ClueText } from "../ui/ClueText";
import { AskFace } from "./AskFaces";
import { overMenu } from "./besideMenu";
import type { Askable, WhoToAsk } from "./people";
import { clueName } from "./words";

const A = Copy.asking;
const FACE = 20;
/** Of each menu, in px: `w-72`. */
const WIDTH = 288;

/** Where a menu was asked for: a finger's square, a pointer, or by a key or a named action. */
export type OpenedBy = "touch" | "pointer" | "key";

export interface AskMenuAt {
  readonly clue: Clue;
  readonly by: OpenedBy;
  /** What it opens beside, on screen: a square, a row, or a point with no size. */
  readonly box: DOMRect;
}

export function AskMenu({
  at,
  open,
  overSheet,
  onClose,
  who,
  you,
  crew,
  resting,
  onEveryone,
  onAsk,
  focusBoard,
}: {
  /** Null until one was asked for. Kept while the menu leaves. */
  at: AskMenuAt | null;
  open: boolean;
  /** The clue list is open under it. */
  overSheet: boolean;
  onClose: () => void;
  who: WhoToAsk;
  you: string | null;
  /** A crew of the reader's, whose table marks the way to them all. */
  crew: Pick<Crew, "people"> | undefined;
  /** The call rests, with its button (FLARE.md F5). */
  resting: boolean;
  onEveryone: (clue: Clue) => void;
  onAsk: (person: Askable, clue: Clue) => void;
  /** Give the board the keyboard. */
  focusBoard: () => void;
}) {
  const crewsRow = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(0);
  const opened = useRef(0);
  const last = useRef(at);
  if (at !== last.current) {
    last.current = at;
    opened.current += 1;
  }
  // The haptic of a held square, where the browser has one and its own long press gave none.
  const touched = open && at?.by === "touch";
  useEffect(() => {
    if (touched && "vibrate" in navigator) navigator.vibrate(10);
  }, [touched]);
  if (at === null) return null;
  const { clue, by, box } = at;
  const label = clueName(clue);
  const person = (one: Askable) => (
    <DropdownMenuItem
      key={one.userId}
      className="pointer-coarse:min-h-11"
      textValue={one.name}
      aria-label={A.menu.person({ name: one.name, label })}
      onSelect={() => onAsk(one, clue)}
    >
      <AskFace person={one} px={FACE} />
      <span className="min-w-0 wrap-anywhere">{one.name}</span>
    </DropdownMenuItem>
  );
  const everyone = who.here.length > 0;
  return (
    // Not modal under a mouse, so a right click on another square opens the menu there at once. A finger's
    // next press puts the menu away and does nothing else.
    <DropdownMenu
      open={open}
      modal={by === "touch" || overSheet}
      onOpenChange={(next) => !next && onClose()}
    >
      <DropdownMenuTrigger asChild>
        <span
          className="pointer-events-none fixed"
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
          }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        key={opened.current}
        data-ask-menu
        className="w-72"
        sideOffset={2}
        collisionPadding={8}
        aria-label={A.menu.ask({ label })}
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Another square's menu has opened in this one's place, and the keyboard is its.
          if (document.querySelector("[data-ask-menu][data-state=open]"))
            return;
          if (!overSheet) focusBoard();
        }}
      >
        <DropdownMenuLabel>
          <span className="block text-ui text-text">{label}</span>
          <span className="block text-ui wrap-anywhere">
            <ClueText clue={clue} />
          </span>
        </DropdownMenuLabel>
        {everyone && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="pointer-coarse:min-h-11"
              disabled={resting}
              aria-description={resting ? Copy.room.flare.resting : undefined}
              onSelect={() => onEveryone(clue)}
            >
              <span
                className="flex justify-center"
                style={{ width: FACE }}
                aria-hidden
              >
                <EyeOpenIcon />
              </span>
              {A.menu.everyone}
            </DropdownMenuItem>
          </>
        )}
        {who.room.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{A.menu.people}</DropdownMenuLabel>
              {who.room.map(person)}
            </DropdownMenuGroup>
          </>
        )}
        {who.crews.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub
              onOpenChange={(next) => {
                const row = crewsRow.current?.getBoundingClientRect();
                if (next && row !== undefined)
                  setOver(overMenu(row, WIDTH, window.innerWidth));
              }}
            >
              <DropdownMenuSubTrigger
                ref={crewsRow}
                className="pointer-coarse:min-h-11"
              >
                {crew !== undefined && (
                  <CrewGlyph people={crew.people} you={you} />
                )}
                {A.menu.crews}
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent
                  className="w-72"
                  sideOffset={over}
                  collisionPadding={8}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <DropdownMenuLabel>{A.crews.note}</DropdownMenuLabel>
                  {who.crews.map(person)}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
