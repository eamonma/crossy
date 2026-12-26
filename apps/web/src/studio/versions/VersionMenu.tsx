// What can be done to a version the maker named: give it another name, or delete it, after a question.
import { useId, useRef, useState } from "react";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Version, Versions } from "../contracts";

const words = Copy.studioVersions;
const { list, create, rename, layout } = Copy.studio;

export function VersionMenu({
  version,
  versions,
  disabled,
}: {
  version: Version;
  versions: Versions;
  /** Something is being done to a version already. */
  disabled: boolean;
}) {
  const [asking, setAsking] = useState<"rename" | "delete" | null>(null);
  const name = version.name ?? "";
  const close = (): void => setAsking(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /** What had the keyboard before was a row of the menu, which has gone. */
  const giveBack = (e: Event): void => {
    e.preventDefault();
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <div className="sv-menu">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon"
            // It still has the keyboard: a disabled button would drop it.
            aria-disabled={disabled || undefined}
            aria-label={list.options({ title: name })}
          >
            <DotsHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            disabled={disabled}
            onSelect={() => setAsking("rename")}
          >
            {list.rename}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={disabled}
            onSelect={() => setAsking("delete")}
          >
            {list.delete}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={asking === "rename"}
        onOpenChange={(open) => !open && close()}
      >
        <DialogContent aria-describedby={undefined} onCloseAutoFocus={giveBack}>
          <DialogHeader>
            <DialogTitle>{words.rename.title}</DialogTitle>
          </DialogHeader>
          <NameForm
            name={name}
            onCancel={close}
            onSave={(wanted) => {
              close();
              void versions.rename(version, wanted);
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog
        open={asking === "delete"}
        onOpenChange={(open) => !open && close()}
      >
        <DialogContent onCloseAutoFocus={giveBack}>
          <DialogHeader>
            <DialogTitle>{words.delete.title({ name })}</DialogTitle>
            <DialogDescription>{words.delete.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={close}>
              {create.cancel}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              onClick={() => {
                close();
                void versions.remove(version);
              }}
            >
              {words.delete.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NameForm({
  name,
  onCancel,
  onSave,
}: {
  name: string;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const id = useId();
  const [wanted, setWanted] = useState(name);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (wanted.trim() !== "") onSave(wanted);
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{layout.nameLabel}</Label>
        <Input
          id={id}
          autoFocus
          autoComplete="off"
          maxLength={200}
          value={wanted}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setWanted(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          {create.cancel}
        </Button>
        <Button type="submit" size="lg" disabled={wanted.trim() === ""}>
          {rename.save}
        </Button>
      </DialogFooter>
    </form>
  );
}
