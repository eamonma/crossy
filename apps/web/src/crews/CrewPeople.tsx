// A crew's people by name, each opening what a press on their chair does (PersonDetails.tsx). For a page
// whose table is drawn among its solved puzzles, where a chair is too small to press.
import { useState } from "react";
import type { ReactNode } from "react";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CrewFace } from "./CrewFaces";
import { crewChairs, onTable } from "./chairs";

export function CrewPeople({
  crew,
  you,
  details,
}: {
  crew: Crew;
  you: string;
  details: (id: string, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const chairs = crewChairs(crew.people, you, onTable(crew)?.here ?? null);
  return (
    <section aria-labelledby="crew-people">
      <h2 id="crew-people" className="text-body font-semibold">
        {Copy.crews.page.table}
      </h2>
      <ul className="crew-people">
        {crew.people.map((person, i) => {
          const { name, note } = chairs[i]!;
          return (
            <li key={person.userId}>
              <Popover
                open={open === person.userId}
                onOpenChange={(next) => setOpen(next ? person.userId : null)}
              >
                <PopoverTrigger asChild>
                  <button type="button" className="crew-item">
                    <CrewFace
                      person={person}
                      name={person.name ?? name}
                      you={you}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {name}
                      {note !== undefined && (
                        <span className="block text-caption text-text-muted">
                          {note}
                        </span>
                      )}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-64" collisionPadding={12}>
                  {details(person.userId, () => setOpen(null))}
                </PopoverContent>
              </Popover>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
