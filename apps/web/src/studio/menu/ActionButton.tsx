// A command as a button on a bar. When it cannot run it stays in reach and says why, to a pointer, a
// keyboard and a screen reader; when it would take letters out, pointing at it fades them.
import { useId, useMemo } from "react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { MutableSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { keyHint } from "../actions/rows";
import type { ActionRow } from "../actions/rows";
import type { ActionContext } from "../contracts";

const NONE: ReadonlySet<number> = new Set();

export function ActionButton({
  row,
  context,
  losing,
  tip,
  variant = "ghost",
  ...props
}: {
  row: ActionRow;
  context: ActionContext;
  losing: MutableSource<ReadonlySet<number>>;
  /** The side its tip is on; none on a phone. */
  tip: "top" | "right" | "bottom" | null;
} & Pick<ComponentProps<typeof Button>, "variant" | "tabIndex">) {
  const id = useId();
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  const { action, reason, preview } = row;
  const key = keyHint(row.key, mac);
  const point = (): void => {
    if (reason === null && action.loses !== undefined)
      losing.set(new Set(action.loses(context)));
  };
  const leave = (): void => losing.set(NONE);
  const note = reason ?? preview;
  const button = (
    <Button
      {...props}
      variant={variant}
      size="lg"
      data-action={row.id}
      aria-disabled={reason !== null || undefined}
      aria-pressed={row.checked}
      aria-describedby={note === null ? undefined : id}
      onPointerEnter={point}
      onPointerLeave={leave}
      onFocus={point}
      onBlur={leave}
      onClick={() => {
        if (reason !== null) return;
        leave();
        action.run(context);
      }}
    >
      {row.short}
      {note !== null && (
        <span id={id} hidden>
          {note}
        </span>
      )}
    </Button>
  );
  // A tip that would only say the button's own name is none.
  const says = row.title !== row.short || key !== null || note !== null;
  if (tip === null) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side={tip} sideOffset={6} hidden={!says}>
        <span className="st-tip">
          {row.title}
          {key !== null && <kbd>{key}</kbd>}
          {note !== null && <span className="st-tip-note">{note}</span>}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
