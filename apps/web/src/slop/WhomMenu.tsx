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
import type { Whom } from "./useAsk";

const C = Copy.slop.ask;
/** No crew's id. */
const JUST_ME = "";

export function WhomMenu({
  whom: { you, crews, crew },
  onChoose,
  children,
}: {
  whom: Whom;
  onChoose: (crewId: string | null) => void;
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
      >
        <DropdownMenuRadioGroup
          value={crew?.crewId ?? JUST_ME}
          onValueChange={(to) => onChoose(to === JUST_ME ? null : to)}
        >
          <div className="slop-menu">
            {crews.map((one) => (
              <DropdownMenuRadioItem key={one.crewId} value={one.crewId}>
                <CrewGlyph people={one.people} you={you} />
                <b>{crewName(one, you)}</b>
              </DropdownMenuRadioItem>
            ))}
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
