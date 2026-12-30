// The maker's saved clues, by answer. They are kept on this device.
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ClueText } from "../../ui/ClueText";
import { spell } from "@crossy/definitions";
import type { SavedClue } from "@crossy/studio-desk";
import type { TextPart } from "@crossy/clues";
import { useClueDesk } from "./useClueDesk";
import "./clues.css";

const text = Copy.studioClues.saved;

const wordsOf = (parts: readonly TextPart[]): string =>
  parts.map((part) => part.t).join("");

const DATE = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});
function fromText(saved: SavedClue): string {
  const at = new Date(saved.at);
  const date = Number.isNaN(at.getTime()) ? "" : DATE.format(at);
  return saved.puzzle === "" ? date : text.from({ puzzle: saved.puzzle, date });
}

export function SavedClueRow({
  saved,
  children,
}: {
  saved: SavedClue;
  /** The button beside it. */
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-ui text-text">
          <ClueText
            clue={{ text: wordsOf(saved.parts), runs: [...saved.parts] }}
          />
        </p>
        <p className="m-0 text-caption text-text-muted">{fromText(saved)}</p>
      </div>
      {children}
    </li>
  );
}

export function SavedClues() {
  const { book, entries, act } = useClueDesk();
  const [query, setQuery] = useState("");
  const fieldId = useId();
  const wanted = spell(query);
  const inGrid = new Set(entries.map((entry) => entry.letters));
  const answers = Object.keys(book.clues)
    .filter((letters) => letters.includes(wanted))
    .sort();
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-ui text-text-muted">{text.about}</p>
      {book.failed !== null && (
        <p role="alert" className="m-0 text-ui text-danger-text">
          {book.failed === "full" ? text.full : text.unavailable}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor={fieldId}>{text.search}</Label>
        <Input
          id={fieldId}
          type="search"
          value={query}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {answers.length === 0 ? (
        <p className="m-0 text-ui text-text">
          {wanted === "" ? text.none : text.noMatch}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {answers.map((letters) => (
            <li key={letters}>
              <p className="m-0 flex items-center gap-2 text-ui text-text">
                <span className="font-mono">{letters}</span>
                {inGrid.has(letters) && (
                  <Badge variant="neutral">{text.inGrid}</Badge>
                )}
              </p>
              <ul className="m-0 list-none p-0">
                {book.clues[letters]!.map((saved, i) => (
                  <SavedClueRow key={i} saved={saved}>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={text.delete({ clue: wordsOf(saved.parts) })}
                      onClick={() => act.removeSaved(letters, i)}
                    >
                      <Cross2Icon />
                    </Button>
                  </SavedClueRow>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
