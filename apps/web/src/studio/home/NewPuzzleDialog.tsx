import { useId, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Symmetry } from "../contracts";
import { GridPicture } from "./GridPicture";
import {
  MAX_SIDE,
  MIN_SIDE,
  SIZES,
  needsSquare,
  readSide,
  tooLong,
} from "./newPuzzle";
import type { NamedSize, NewPuzzle } from "./newPuzzle";

const words = Copy.studio.create;
const SYMMETRIES = [
  "rotational",
  "leftRight",
  "upDown",
  "quarterTurn",
  "diagonal",
  "antiDiagonal",
  "none",
] as const satisfies readonly Symmetry[];
const NAMED: readonly NamedSize[] = ["daily", "sunday", "mini"];

export function NewPuzzleDialog({
  open,
  onOpenChange,
  onCreate,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Make it and open it. False leaves the box open, with `error` saying why. */
  onCreate: (puzzle: NewPuzzle) => Promise<void>;
  error: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          <DialogDescription>{words.description}</DialogDescription>
        </DialogHeader>
        <Form
          error={error}
          onCreate={onCreate}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function Form({
  error,
  onCreate,
  onCancel,
}: {
  error: string | null;
  onCreate: (puzzle: NewPuzzle) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [size, setSize] = useState<NamedSize | "custom">("daily");
  const [typed, setTyped] = useState({ cols: "15", rows: "15" });
  const [symmetry, setSymmetry] = useState<Symmetry>("rotational");
  const [theme, setTheme] = useState("");
  const [making, setMaking] = useState(false);

  const cols = size === "custom" ? readSide(typed.cols) : SIZES[size];
  const rows = size === "custom" ? readSide(typed.rows) : SIZES[size];
  const square = cols === rows;
  const chosen = needsSquare(symmetry) && !square ? "rotational" : symmetry;
  const puzzle =
    cols === null || rows === null
      ? null
      : { cols, rows, symmetry: chosen, theme };
  const long = puzzle === null ? null : tooLong(puzzle);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (puzzle === null || making) return;
        setMaking(true);
        void onCreate(puzzle).finally(() => setMaking(false));
      }}
    >
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-ui font-medium">{words.size}</legend>
        <div className="st-sizes">
          {NAMED.map((name) => (
            <SizeChoice
              key={name}
              name={`${id}-size`}
              checked={size === name}
              onChoose={() => {
                setSize(name);
                // A mini has no room for a pattern to mirror; the others start as they are printed.
                setSymmetry(name === "mini" ? "none" : "rotational");
              }}
              side={SIZES[name]}
              label={words[name]}
              note={Copy.studio.list.size({
                cols: SIZES[name],
                rows: SIZES[name],
              })}
            />
          ))}
          <SizeChoice
            name={`${id}-size`}
            checked={size === "custom"}
            onChoose={() => setSize("custom")}
            label={words.custom}
          />
        </div>
      </fieldset>
      {size === "custom" && (
        <div className="grid grid-cols-2 gap-3">
          {(["cols", "rows"] as const).map((side) => {
            const wrong = readSide(typed[side]) === null;
            return (
              <div key={side} className="flex flex-col gap-1">
                <Label htmlFor={`${id}-${side}`}>{words[side]}</Label>
                <Input
                  id={`${id}-${side}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={typed[side]}
                  aria-invalid={wrong}
                  aria-describedby={wrong ? `${id}-${side}-error` : undefined}
                  onChange={(e) =>
                    setTyped({ ...typed, [side]: e.target.value })
                  }
                />
                {wrong && (
                  <p
                    id={`${id}-${side}-error`}
                    className="m-0 text-caption text-danger-text"
                  >
                    {words.sizeError({ min: MIN_SIDE, max: MAX_SIDE })}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-symmetry`}>{words.symmetry}</Label>
        <select
          id={`${id}-symmetry`}
          className="field st-select"
          value={chosen}
          aria-describedby={`${id}-symmetry-hint`}
          onChange={(e) => setSymmetry(e.target.value as Symmetry)}
        >
          {SYMMETRIES.filter((s) => square || !needsSquare(s)).map((s) => (
            <option key={s} value={s}>
              {Copy.studio.symmetry[s]}
            </option>
          ))}
        </select>
        <p
          id={`${id}-symmetry-hint`}
          className="m-0 text-caption text-text-muted"
        >
          {words.symmetryHint}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-theme`}>{words.theme}</Label>
        <textarea
          id={`${id}-theme`}
          className="field st-textarea"
          rows={3}
          spellCheck={false}
          placeholder={words.themePlaceholder}
          value={theme}
          aria-describedby={`${id}-theme-hint`}
          onChange={(e) => setTheme(e.target.value)}
        />
        <p id={`${id}-theme-hint`} className="m-0 text-caption text-text-muted">
          {long === null
            ? words.themeHint
            : words.themeTooLong({ answer: long })}
        </p>
      </div>
      {error !== null && (
        <p role="alert" className="m-0 text-caption text-danger-text">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          {words.cancel}
        </Button>
        <Button type="submit" size="lg" disabled={puzzle === null || making}>
          {words.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}

function SizeChoice({
  name,
  checked,
  onChoose,
  side,
  label,
  note,
}: {
  name: string;
  checked: boolean;
  onChoose: () => void;
  side?: number;
  label: string;
  note?: string;
}) {
  return (
    <label className="st-size">
      <input
        type="radio"
        className="sr-only"
        name={name}
        checked={checked}
        onChange={onChoose}
      />
      {side === undefined ? (
        <span className="st-size-any" aria-hidden />
      ) : (
        <GridPicture
          className="st-size-picture"
          puzzle={{ rows: side, cols: side, blocks: [], filled: [] }}
        />
      )}
      <span className="text-ui font-medium">{label}</span>
      {note !== undefined && (
        <span className="text-caption text-text-muted">{note}</span>
      )}
    </label>
  );
}
