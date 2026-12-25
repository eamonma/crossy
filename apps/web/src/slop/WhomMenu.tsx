// Whom a puzzle is for: the crews, each with its table, and just the person asking. What opens the menu is
// drawn by the page it is on.
import type { ReactElement } from "react";
import { PersonIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CrewGlyph } from "../crews/CrewGlyph";
import { crewName } from "../crews/words";
import { ACROSS } from "./across";
import type { Whom } from "./useAsk";

const C = Copy.slop.ask;
/** No crew's id. */
const JUST_ME = "";

export function WhomMenu({
  whom: { you, crews, crew },
  onChoose,
  across = false,
  children,
}: {
  whom: Whom;
  onChoose: (crewId: string | null) => void;
  /** The list lies across, under the button (across.ts). */
  across?: boolean;
  /** The button. */
  children: ReactElement;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-auto"
        collisionPadding={12}
        aria-label={C.who}
        {...(across && ACROSS)}
      >
        <DropdownMenuRadioGroup
          value={crew?.crewId ?? JUST_ME}
          onValueChange={(to) => onChoose(to === JUST_ME ? null : to)}
        >
          <div className="slop-menu" data-across={across || undefined}>
            {crews.map((one) => {
              const name = crewName(one, you);
              return (
                <DropdownMenuRadioItem key={one.crewId} value={one.crewId}>
                  <CrewGlyph people={one.people} you={you} />
                  <b
                    // Room for a long name in two rows, where the list lies across (slop.css).
                    {...(name.length > 16 && {
                      style: {
                        ["--least" as string]: `${Math.ceil(name.length / 2) + 2}ch`,
                      },
                    })}
                  >
                    {name}
                  </b>
                </DropdownMenuRadioItem>
              );
            })}
            <DropdownMenuRadioItem value={JUST_ME}>
              <PersonIcon />
              <span>
                <b>{C.justMe}</b>
                <small>{C.justMeNote}</small>
              </span>
            </DropdownMenuRadioItem>
          </div>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
