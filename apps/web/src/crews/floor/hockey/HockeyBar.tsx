// All that is written while a match is on: the way out, the score, and over the far mallet, between two points, the menu
// of the crew's animals. Over the rink, or at its sides where a wide window has floor there.
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { Copy } from "@crossy/copy/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Stage } from "../stage";
import type { HockeySeen } from "./rinkside";
import { sayOther, sayPlayers, sayScore } from "./words";

const C = Copy.crews.hockey;

export function HockeyBar({
  seen,
  isKeyed,
  stage,
  host,
}: {
  seen: HockeySeen;
  /** Whoever is here came by the keyboard, so that is where the way out has to be. */
  isKeyed: boolean;
  stage: RefObject<Stage | null>;
  /** The dialog, which everything else is behind. */
  host: RefObject<HTMLElement | null>;
}) {
  const leave = useRef<HTMLButtonElement>(null);
  const chooser = useRef<HTMLButtonElement>(null);
  const [players, setPlayers] = useState<readonly string[]>([]);
  useEffect(() => {
    if (isKeyed) leave.current?.focus();
    const on = stage.current;
    if (on === null) return;
    on.hockey.chooser = chooser.current;
    return () => {
      on.hockey.chooser = null;
      on.hockey.menu(false);
    };
  }, [isKeyed, stage]);
  const side = (name: string, score: number, leads: boolean) => (
    <span className="crew-floor-side" data-leads={leads || undefined}>
      <span>{name}</span>
      <b>{score}</b>
    </span>
  );
  return (
    <>
      <div
        className="crew-floor-rink"
        data-beside={seen.aside !== null || undefined}
        style={{ "--rink": `${seen.aside ?? 0}px` } as CSSProperties}
      >
        <button
          ref={leave}
          type="button"
          className="crew-floor-glazed"
          aria-label={C.leaveSpoken}
          aria-describedby="crew-hockey-spoken"
          onClick={() => stage.current?.hockey.leave()}
        >
          {C.leave}
        </button>
        <p className="crew-floor-glazed" aria-hidden>
          {side(Copy.crews.you, seen.score.mine, seen.hasWon === true)}
          {side(sayOther(seen.kind), seen.score.theirs, seen.hasWon === false)}
        </p>
        <p className="sr-only" role="status">
          {sayScore(seen)}
        </p>
        <p id="crew-hockey-spoken" className="sr-only">
          {C.spoken}
        </p>
      </div>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) setPlayers(stage.current?.hockey.players ?? []);
          stage.current?.hockey.menu(open);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            ref={chooser}
            type="button"
            className="crew-floor-chooser"
            aria-label={C.choose}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          container={host.current}
          align="center"
          className="w-auto"
          onCloseAutoFocus={(e) => {
            // A mouse has gone back to its mallet.
            if (!isKeyed) e.preventDefault();
          }}
        >
          <DropdownMenuRadioGroup
            value={seen.kind ?? ""}
            onValueChange={(kind) => stage.current?.hockey.seat(kind)}
          >
            {sayPlayers(players).map(({ name, animals }) => (
              <DropdownMenuGroup key={name} aria-label={name}>
                <DropdownMenuLabel>{name}</DropdownMenuLabel>
                {animals.map((animal) => (
                  <DropdownMenuRadioItem key={animal.kind} value={animal.kind}>
                    {animal.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
