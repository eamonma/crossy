// Autofill's options, in one box: how good a word must be, whether crude words count, and what the
// grid shows while it works. It opens beside the Autofill button, from the Word list, and as a
// command. A choice takes effect as it is made.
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Segmented } from "../../ui/settings/layout";
import { usePreferences, useStudio } from "../contracts";
import type { PanelProps } from "../contracts";
import { AnimationChoice } from "../motion";

const { fill: text, wordList } = Copy.studioWords;
type Parts = Pick<PanelProps, "studio" | "services">;

export function AutofillOptions({
  open,
  onOpenChange,
  studio,
  services: { preferences },
}: Parts & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { crudeWords } = usePreferences(preferences);
  const crudeHint = useId();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{text.options.title}</DialogTitle>
          <DialogDescription>{text.options.about}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5 text-ui">
          <MinScore studio={studio} />
          <div>
            <Label>
              <Switch
                checked={crudeWords}
                aria-describedby={crudeHint}
                onCheckedChange={(on) => preferences.set({ crudeWords: on })}
              />
              {wordList.crude}
            </Label>
            <p
              id={crudeHint}
              className="mt-1 mb-0 text-caption text-text-muted"
            >
              {wordList.crudeHint}
            </p>
          </div>
          <AnimationChoice preferences={preferences} />
        </div>
        <DialogFooter>
          <Button size="lg" onClick={() => onOpenChange(false)}>
            {text.options.done}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The button for it, with its own box. `short` where Autofill is right beside it. */
export function AutofillOptionsButton({
  short = false,
  ...parts
}: Parts & { short?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="quietLink"
        aria-haspopup="dialog"
        aria-label={short ? text.options.title : undefined}
        onClick={() => setOpen(true)}
      >
        {short ? text.options.short : text.options.title}
      </Button>
      <AutofillOptions {...parts} open={open} onOpenChange={setOpen} />
    </>
  );
}

const SCORES = ["50", "60", "80"] as const;

/** The lowest score autofill may use. */
function MinScore({ studio }: Pick<Parts, "studio">) {
  const minScore = useStudio(studio, (s) => s.document.autofill.minScore);
  const editable = useStudio(studio, (s) => s.editable);
  const label = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={label} className="font-medium">
          {text.minScore}
        </span>
        <Segmented
          ariaLabelledBy={label}
          value={String(minScore)}
          options={[
            ...SCORES,
            ...(SCORES.some((s) => s === String(minScore))
              ? []
              : [String(minScore)]),
          ].map((value) => ({ value, label: value }))}
          onChange={(value) =>
            editable &&
            studio.run({
              type: "setAutofill",
              settings: { minScore: Number(value) },
            })
          }
        />
      </div>
      <p className="m-0 text-caption text-text-muted">{text.minScoreHint}</p>
    </div>
  );
}
