// What the puzzle's maker wrote to whoever solves the puzzle, and the copyright line (PROTOCOL.md section
// 12). A note can give an answer away, so every place says that there is one and none shows the words
// until a person opens them: a line at the head of the clues on a desk and in a phone's list, and a phone's
// own line under its clue bar, since the list is out of sight there.
import { useId, useState } from "react";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import "./makersNote.css";

const LINE =
  "hit-target-y flex w-full items-center gap-1.5 text-left text-ui font-medium text-text-muted outline-none hover:text-text focus-visible:ring-2 focus-visible:ring-focus-ring";

export function MakersNote({
  note,
  className,
}: {
  note: string | undefined;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (note === undefined) return null;
  return (
    <div data-part="note" className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((was) => !was)}
        className={cn(LINE, "rounded-2 py-1")}
      >
        <ChevronRightIcon
          aria-hidden
          className={cn("size-3.5 shrink-0", open && "rotate-90")}
        />
        {Copy.solve.note}
      </button>
      {open && (
        <p id={id} className="makers-words pt-0.5 pb-2 pl-5 text-ui text-text">
          {note}
        </p>
      )}
    </div>
  );
}

/** A phone's: the words open over the board, which stays where it is. */
export function MakersNoteBar({ note }: { note: string | undefined }) {
  if (note === undefined) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-part="note"
          className={cn(
            LINE,
            "justify-center border-b border-dashed border-border-dashed py-1.5 focus-visible:ring-inset md:hidden",
          )}
        >
          {Copy.solve.note}
          <ChevronRightIcon aria-hidden className="size-3.5 rotate-90" />
        </button>
      </PopoverTrigger>
      <PopoverContent collisionPadding={12} className="w-auto md:hidden">
        <div className="makers-note-over">
          <p
            tabIndex={0}
            className="makers-words p-2 text-body text-text outline-none"
          >
            {note}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function CopyrightLine({
  line,
  className,
}: {
  line: string | undefined;
  className?: string;
}) {
  return line === undefined ? null : (
    <p
      data-part="copyright"
      className={cn(
        "makers-copyright text-caption text-text-subtle",
        className,
      )}
    >
      {line}
    </p>
  );
}
