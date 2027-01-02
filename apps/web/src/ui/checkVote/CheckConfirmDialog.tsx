import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** The solo check's confirmation: the end-game Dialog register exactly, non-destructive styling
 * (PROTOCOL.md §10: the command is the confirmed intent, so this dialog is the whole soft gate;
 * D27). Confirm re-derives fullness from sequenced state (R2) and the dialog closes quietly
 * either way: when stale, the disabled row and its remaining-cells hint are the explanation,
 * never a toast. */
export function CheckConfirmDialog({
  open,
  onOpenChange,
  onCheckPuzzle,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCheckPuzzle: () => boolean;
  /** Where the focus goes as the dialog closes, when what opened it may be gone by then. */
  returnFocus?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          if (returnFocus === undefined) return;
          e.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{Copy.check.confirm.title}</DialogTitle>
          <DialogDescription>{Copy.check.confirm.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            {Copy.check.confirm.cancel}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              onCheckPuzzle();
              onOpenChange(false);
            }}
          >
            {Copy.check.confirm.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
