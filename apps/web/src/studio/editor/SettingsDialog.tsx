// Puzzle settings: the lines printed with the puzzle, size, symmetry and the maker's own notes. Nothing changes until
// Save, which is one undo step. A smaller size says first what it would cut off.
import { useId, useMemo, useState } from "react";
import { apply, warnings } from "@crossy/studio";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { words } from "../actions/words";
import type { StudioStore, Symmetry } from "../contracts";
import {
  MAX_SIDE,
  MIN_SIDE,
  SYMMETRIES,
  needsSquare,
  readSide,
} from "../home/newPuzzle";
import { Select } from "../Select";
import {
  cutBy,
  hasFileName,
  readSettings,
  saveSettings,
  settingsCommands,
} from "./settings";
import type { PuzzleSettings } from "./settings";

const { setup } = words;
const create = Copy.studio.create;

export function SettingsDialog({
  open,
  onOpenChange,
  studio,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studio: StudioStore;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-dvh overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{words.settings}</DialogTitle>
        </DialogHeader>
        <Form studio={studio} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Form({
  studio,
  onClose,
}: {
  studio: StudioStore;
  onClose: () => void;
}) {
  const id = useId();
  const { document } = studio.read();
  const [was] = useState(() => readSettings(document));
  const [typed, setTyped] = useState({
    title: was.title,
    byline: was.byline,
    copyright: was.copyright,
    blurb: was.blurb,
    mine: was.mine,
    notes: was.notes,
    cols: String(was.cols),
    rows: String(was.rows),
    symmetry: was.symmetry,
  });
  const set = (change: Partial<typeof typed>): void =>
    setTyped((now) => ({ ...now, ...change }));

  // A grid already smaller or larger than the box offers can keep the side it has.
  const side = (name: "cols" | "rows"): number | null =>
    typed[name].trim() === String(was[name])
      ? was[name]
      : readSide(typed[name]);
  const cols = side("cols");
  const rows = side("rows");
  const square = cols === rows;
  const symmetry: Symmetry =
    needsSquare(typed.symmetry) && !square ? "rotational" : typed.symmetry;
  const next: PuzzleSettings | null =
    cols === null || rows === null ? null : { ...typed, cols, rows, symmetry };
  const cut = next === null ? null : cutBy(document, next);
  const cuts = cut !== null && cut.letters > 0;
  const lopsided = useMemo(() => {
    if (cols === null || rows === null) return false;
    const after = settingsCommands({ ...was, cols, rows, symmetry });
    return warnings(after.reduce(apply, document)).some(
      ({ code }) => code === "NOT_SYMMETRIC",
    );
  }, [document, was, cols, rows, symmetry]);

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (next === null) return;
        saveSettings(studio, next);
        onClose();
      }}
    >
      {(["title", "byline", "copyright"] as const).map((name) => (
        <div key={name} className="flex flex-col gap-1">
          <Label htmlFor={`${id}-${name}`}>{setup[name]}</Label>
          <Input
            id={`${id}-${name}`}
            autoComplete="off"
            maxLength={200}
            value={typed[name]}
            placeholder={
              name === "byline" ? setup.bylinePlaceholder : undefined
            }
            onChange={(e) => set({ [name]: e.target.value })}
          />
        </div>
      ))}
      {hasFileName(document, typed) && (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${id}-mine`}>{setup.mine}</Label>
          <Switch
            id={`${id}-mine`}
            checked={typed.mine}
            onCheckedChange={(mine) => set({ mine })}
          />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-blurb`}>{setup.solversNote}</Label>
        <textarea
          id={`${id}-blurb`}
          className="field st-textarea"
          rows={2}
          maxLength={5000}
          value={typed.blurb}
          onChange={(e) => set({ blurb: e.target.value })}
        />
      </div>
      <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
        <legend className="mb-1 p-0 text-ui font-medium">{setup.size}</legend>
        <div className="grid grid-cols-2 gap-3">
          {(["cols", "rows"] as const).map((name) => {
            const wrong = side(name) === null;
            return (
              <div key={name} className="flex flex-col gap-1">
                <Label htmlFor={`${id}-${name}`}>{create[name]}</Label>
                <Input
                  id={`${id}-${name}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={typed[name]}
                  aria-invalid={wrong}
                  aria-describedby={`${id}-size-hint`}
                  onChange={(e) => set({ [name]: e.target.value })}
                />
              </div>
            );
          })}
        </div>
        <p
          id={`${id}-size-hint`}
          role={next === null || cuts ? "alert" : undefined}
          className={
            next === null || cuts
              ? "m-0 text-caption text-danger-text"
              : "m-0 text-caption text-text-muted"
          }
        >
          {next === null
            ? create.sizeError({ min: MIN_SIDE, max: MAX_SIDE })
            : cut !== null && cuts
              ? [
                  setup.cuts({ count: cut.letters }),
                  cut.locked > 0 && setup.cutsLocked({ count: cut.locked }),
                  cut.blacks > 0 && setup.cutsBlacks({ count: cut.blacks }),
                ]
                  .filter(Boolean)
                  .join(" ")
              : setup.sizeHint}
        </p>
      </fieldset>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-symmetry`}>{create.symmetry}</Label>
        <Select
          id={`${id}-symmetry`}
          value={symmetry}
          aria-describedby={lopsided ? `${id}-symmetry-hint` : undefined}
          onChange={(e) => set({ symmetry: e.target.value as Symmetry })}
        >
          {SYMMETRIES.filter((s) => square || !needsSquare(s)).map((s) => (
            <option key={s} value={s}>
              {Copy.studio.symmetry[s]}
            </option>
          ))}
        </Select>
        {lopsided && (
          <p
            id={`${id}-symmetry-hint`}
            className="m-0 text-caption text-text-muted"
          >
            {setup.lopsided}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-notes`}>{setup.notes}</Label>
        <textarea
          id={`${id}-notes`}
          className="field st-textarea"
          rows={3}
          value={typed.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          {setup.cancel}
        </Button>
        <Button type="submit" size="lg" disabled={next === null}>
          {cuts ? setup.saveAndCut : setup.save}
        </Button>
      </DialogFooter>
    </form>
  );
}
