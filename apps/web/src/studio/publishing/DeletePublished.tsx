// The question before a published puzzle is deleted: what was published stays, unless its maker wants
// it withdrawn too. That comes first, so a puzzle is never gone from the list with a withdrawal that
// failed behind it.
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
import type { PublishingPort } from "../contracts";
import "./publishing.css";

const words = Copy.studioPublish.delete;

/** Take back what people can start a room on. False: the account could not be asked. */
export async function withdrawLatest(
  port: PublishingPort,
  id: string,
): Promise<boolean> {
  const listed = await port.editions(id);
  if (listed.status !== "listed") return listed.status === "gone";
  const [latest] = listed.editions;
  if (latest === undefined || latest.withdrawnAt !== null) return true;
  const { status } = await port.withdraw(id, latest.number);
  return status === "withdrawn" || status === "gone";
}

export function DeletePublished({
  puzzle,
  port,
  onDelete,
  onClose,
}: {
  /** Null: no question. */
  puzzle: { readonly id: string; readonly title: string } | null;
  port: PublishingPort;
  onDelete: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const [too, setToo] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const confirm = async (): Promise<void> => {
    setWorking(true);
    setFailed(false);
    const free = !too || (await withdrawLatest(port, puzzle!.id));
    setWorking(false);
    if (free) onDelete();
    else setFailed(true);
  };
  return (
    <Dialog
      open={puzzle !== null}
      onOpenChange={(open) => !open && !working && onClose()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {words.title({ title: puzzle?.title ?? "" })}
          </DialogTitle>
          <DialogDescription>{words.body}</DialogDescription>
        </DialogHeader>
        <label className="sp-check" htmlFor={id}>
          <input
            id={id}
            type="checkbox"
            checked={too}
            disabled={working}
            onChange={(e) => setToo(e.target.checked)}
          />
          {words.withdraw}
        </label>
        {failed && (
          <p role="alert" className="sp-stopped sp-line">
            {words.failed}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="ghost"
            size="lg"
            disabled={working}
            onClick={onClose}
          >
            {words.cancel}
          </Button>
          <Button
            variant="destructive"
            size="lg"
            disabled={working}
            aria-busy={working}
            onClick={() => void confirm()}
          >
            {words.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
