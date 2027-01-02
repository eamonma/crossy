// Who a new game is with: a plain radio group, so the arrows move in it and a form's keys work. Beside the
// board on a wide page; behind a button at the foot on a narrow one.
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDownIcon, Link2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CrewGlyph } from "../crews/CrewGlyph";
import { ErrorLine } from "../ui/ErrorLine";
import type { Company } from "./company";
import type { NewGame } from "./useNewGame";

const C = Copy.crews.newGame;

/** How many crews are listed before Show all. */
const SHOWN = 5;

export function PlayWith({
  game,
  all = false,
}: {
  game: NewGame;
  /** There is room for every crew. */
  all?: boolean;
}) {
  const [open, setOpen] = useState(all);
  const { companies, company, opened } = game;
  const crews = companies.slice(0, -1);
  const listed =
    open || crews.length <= SHOWN + 1
      ? crews
      : crews.filter(
          (one, i) => i < SHOWN || one === company || one.key === opened,
        );
  const count = crews.filter((one) => one.whom.kind === "crew").length;
  const option = (one: Company): ReactNode => (
    <label key={one.key} className="ng-person focus-host">
      <span className="ng-person-mark">
        <Mark company={one} you={game.you} />
      </span>
      <span className="ng-person-words">
        <span className="ng-person-title">{one.title}</span>
        {one.note !== null && (
          <span className="ng-person-note">{one.note}</span>
        )}
      </span>
      <input
        type="radio"
        name="with"
        checked={one === company}
        onChange={() => game.playWith(one)}
      />
    </label>
  );
  return (
    <fieldset className="ng-people">
      <legend className="ng-heading">{C.with}</legend>
      {listed.map(option)}
      {listed.length < crews.length && (
        <div className="ng-more">
          <Button
            type="button"
            variant="quietLink"
            onClick={() => setOpen(true)}
          >
            {C.showAll({ count })}
          </Button>
        </div>
      )}
      {game.noCrews && (
        <div className="ng-aside">
          <ErrorLine>{Copy.crews.loadFailed}</ErrorLine>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={game.reloadCrews}
          >
            {Copy.crews.retry}
          </Button>
        </div>
      )}
      {option(companies.at(-1)!)}
    </fieldset>
  );
}

function Mark({ company, you }: { company: Company; you: string }) {
  return company.people.length === 0 ? (
    <Link2Icon aria-hidden className="ng-mark" />
  ) : (
    <CrewGlyph you={you} people={company.people} />
  );
}

/** The choice on a narrow page: what is chosen, and every other choice in a sheet over the page. */
export function PlayWithButton({ game }: { game: NewGame }) {
  const [open, setOpen] = useState(false);
  const line = useId();
  const { company } = game;
  return (
    <>
      <button
        type="button"
        className="ng-who"
        aria-label={C.change({ who: company.title })}
        onClick={() => setOpen(true)}
      >
        <Mark company={company} you={game.you} />
        <span className="ng-who-words">
          <span className="ng-person-note">{C.with}</span>
          <span className="ng-person-title">{company.title}</span>
        </span>
        <ChevronDownIcon aria-hidden />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          aria-describedby={company.line === null ? undefined : line}
        >
          <SheetTitle className="sr-only">{C.who}</SheetTitle>
          <div className="ng-sheet">
            <div className="ng-sheet-people">
              <PlayWith game={game} all />
            </div>
            {company.line !== null && (
              <p id={line} className="ng-line">
                {company.line}
              </p>
            )}
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => setOpen(false)}
            >
              {C.back}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
