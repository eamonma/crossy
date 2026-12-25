// The switch that shows what was typed to the friends in the waiting room. On unless somebody turns it off.
import { useId } from "react";
import { Copy } from "@crossy/copy/web";
import { Switch } from "@/components/ui/switch";

const C = Copy.slop.ask;

export function ShowPrompt({
  on,
  onChange,
  crew,
  note = null,
  disabled = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  /** What the crew is called that the puzzle is for, or null. */
  crew: string | null;
  /** Under the switch, where there is something the switch does not say. */
  note?: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="slop-keep">
      <div>
        <label htmlFor={id}>
          {crew === null ? C.show : C.showTo({ crew })}
        </label>
        {note !== null && <p id={`${id}note`}>{note}</p>}
      </div>
      <Switch
        id={id}
        checked={on}
        disabled={disabled}
        onCheckedChange={onChange}
        {...(note !== null && { "aria-describedby": `${id}note` })}
      />
    </div>
  );
}
