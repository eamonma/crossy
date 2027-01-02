// A field with its button inside, at the end: one thing to look at, and what is typed has the whole width.
// Enter does what the button does.
import { useId } from "react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InlineError } from "../../ui/settings/layout";
import { cx } from "../../ui/primitives";

export function FieldWithButton({
  label,
  labelled = false,
  button,
  ready,
  wrong = null,
  value,
  onType,
  onPress,
  disabled = false,
  ...field
}: {
  label: string;
  /** The label stands over the field. Where a head has said as much, it is for a screen reader alone. */
  labelled?: boolean;
  button: string;
  /** There is enough in the field to press the button. */
  ready: boolean;
  /** What is wrong with what was sent. */
  wrong?: string | null;
  value: string;
  onType: (typed: string) => void;
  onPress: () => void;
  disabled?: boolean;
} & Pick<
  ComponentProps<"input">,
  | "placeholder"
  | "maxLength"
  | "autoFocus"
  | "autoCapitalize"
  | "spellCheck"
  | "enterKeyHint"
>) {
  const id = useId();
  return (
    <form
      className="flex min-w-0 flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onPress();
      }}
    >
      <Label htmlFor={id} className={cx(!labelled && "sr-only")}>
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        autoComplete="off"
        disabled={disabled}
        aria-invalid={wrong !== null || undefined}
        onChange={(e) => onType(e.target.value)}
        end={
          <Button type="submit" variant="ghost" disabled={disabled || !ready}>
            {button}
          </Button>
        }
        {...field}
      />
      <InlineError message={wrong} />
    </form>
  );
}
