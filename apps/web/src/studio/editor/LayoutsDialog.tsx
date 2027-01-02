// Every layout with its picture, the ones a person saved, and the one new puzzles open in.
import { useId } from "react";
import { TrashIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ListRow, ListRowText } from "@/components/ui/list-row";
import { Select } from "@/components/ui/select";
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
    ...PRESETS.map(({ id, name }) => ({ id, name, saved: false })),
    ...state.saved.map(({ id, name }) => ({ id, name, saved: true })),
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-dvh overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
        </DialogHeader>
        <ul className="m-0 flex list-none flex-col p-0">
          {all.map(({ id, name, saved }) => (
            <li key={id} className="flex items-center">
              <ListRow
                className="items-center"
                aria-current={id === state.current}
                onClick={() => choose(id)}
              >
                <LayoutPicture layout={layouts.layoutFor(id)} />
                <ListRowText>{name}</ListRowText>
              </ListRow>
              {saved && (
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
