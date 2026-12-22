// Every layout with what it is for, the ones a person saved, and the one new puzzles open in.
import { useId } from "react";
import { TrashIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "../Select";
import { LayoutPicture } from "../layout/LayoutPicture";
import type { DeskState, LayoutStore } from "../layout/layoutStore";
import { PRESETS } from "../layout/presets";

const words = Copy.studio.layout;
/** No layout has this id. */
const FIRST_STEP = "";

export function LayoutsDialog({
  open,
  onOpenChange,
  layouts,
  state,
  roomy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layouts: LayoutStore;
  state: DeskState;
  roomy: boolean;
}) {
  const id = useId();
  const choose = (layout: string): void => {
    layouts.select(layout);
    onOpenChange(false);
  };
  const all = [
    ...PRESETS.map(({ id, name, about }) => ({ id, name, about })),
    ...state.saved.map(({ id, name }) => ({ id, name, about: null })),
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          <DialogDescription>{words.description}</DialogDescription>
        </DialogHeader>
        <ul className="st-layouts">
          {all.map(({ id, name, about }) => (
            <li key={id} data-current={id === state.current || undefined}>
              <button
                type="button"
                className="st-layouts-row"
                aria-current={id === state.current}
                onClick={() => choose(id)}
              >
                <LayoutPicture layout={layouts.layoutFor(id)} />
                <span className="min-w-0">
                  <span className="block text-ui font-medium">{name}</span>
                  {about !== null && (
                    <span className="block text-caption text-text-muted">
                      {about}
                    </span>
                  )}
                </span>
              </button>
              {about === null && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={words.deleteNamed({ name })}
                  onClick={() => layouts.removeSaved(id)}
                >
                  <TrashIcon />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {roomy && (
          <Button
            variant="secondary"
            size="lg"
            className="self-start"
            onClick={() => {
              layouts.edit(true);
              onOpenChange(false);
            }}
          >
            {words.edit}
          </Button>
        )}
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${id}-home`}>{words.forNew}</Label>
          <Select
            id={`${id}-home`}
            value={state.home ?? FIRST_STEP}
            onChange={({ target: { value } }) =>
              layouts.setHome(value === FIRST_STEP ? null : value)
            }
          >
            <option value={FIRST_STEP}>{words.firstStep}</option>
            {all.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      </DialogContent>
    </Dialog>
  );
}
