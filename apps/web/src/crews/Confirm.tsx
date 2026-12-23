// A question before something that cannot be undone. The button says what it does, stays down while the
// server answers, and says why not where it stands.
import { useState } from "react";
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
import { ErrorLine } from "../ui/ErrorLine";

export interface Question {
  readonly title: string;
  readonly body: string;
  readonly yes: string;
  /** Takes something from someone. Making a new link does not. */
  readonly grave: boolean;
  /** Do it. Resolves to why not as a sentence, or null once it is done. */
  readonly act: () => Promise<string | null>;
}

export function Confirm({
  question,
  onClose,
}: {
  question: Question | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  function close(): void {
    setRefused(null);
    onClose();
  }
  async function act(): Promise<void> {
    if (question === null) return;
    setBusy(true);
    setRefused(null);
    const why = await question.act();
    setBusy(false);
    if (why === null) onClose();
    else setRefused(why);
  }
  return (
    <Dialog open={question !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent role="alertdialog" showCloseButton={false}>
        {question !== null && (
          <>
            <div className="crew-words">
              <DialogHeader>
                <DialogTitle>{question.title}</DialogTitle>
                <DialogDescription>{question.body}</DialogDescription>
              </DialogHeader>
            </div>
            {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
            <DialogFooter>
              <Button variant="secondary" size="lg" onClick={close}>
                {Copy.crews.settings.cancel}
              </Button>
              <Button
                variant={question.grave ? "destructive" : "default"}
                size="lg"
                disabled={busy}
                onClick={() => void act()}
              >
                {question.yes}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
