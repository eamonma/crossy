// The brass plate on the poster's frame: whom the puzzle is for, how large and how hard, as a gallery says
// who painted what. Each part opens a menu.
import type { ComponentProps } from "react";
import { CaretSortIcon } from "@radix-ui/react-icons";
import { SLOP_LEVELS, SLOP_SIZES } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ACROSS } from "../across";
import type { Ask } from "../useAsk";
import { WhomMenu } from "../WhomMenu";

const C = Copy.slop.ask;
/** A crew's name longer than this has a row of its own. */
const LONG = 16;
const geometry = (n: number): string =>
  Copy.common.geometry({ cols: n, rows: n });

function Part({
  label,
  says,
  ...press
}: { label: string; says: string } & ComponentProps<"button">) {
  return (
    <button type="button" aria-label={`${label}: ${says}`} {...press}>
      <span>{says}</span>
      <CaretSortIcon aria-hidden />
    </button>
  );
}

function Choice<V extends string>({
  label,
  value,
  options,
  onChoose,
  across,
  disabled,
}: {
  label: string;
  value: V;
  options: readonly { readonly value: V; readonly says: string }[];
  onChoose: (value: V) => void;
  across: boolean;
  disabled: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Part
          label={label}
          says={options.find((one) => one.value === value)!.says}
          disabled={disabled}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-auto"
        align="center"
        collisionPadding={12}
        aria-label={label}
        {...(across && ACROSS)}
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(to) => onChoose(to as V)}
        >
          <div className="slop-menu" data-across={across || undefined}>
            {options.map((one) => (
              <DropdownMenuRadioItem key={one.value} value={one.value}>
                <b>{one.says}</b>
              </DropdownMenuRadioItem>
            ))}
          </div>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Plate({
  ask: { asking, change, whom },
  across = false,
  disabled,
}: {
  ask: Ask;
  /** Its lists lie across, under the plate (across.ts). */
  across?: boolean;
  disabled: boolean;
}) {
  const crew = whom.name ?? C.justMe;
  return (
    <div className="sp-plate" data-long={crew.length > LONG || undefined}>
      {whom.crews.length > 0 && (
        <WhomMenu
          whom={whom}
          across={across}
          onChoose={(crewId) => change({ crewId })}
        >
          <Part
            className="sp-plate-whom"
            label={C.who}
            says={crew}
            disabled={disabled}
          />
        </WhomMenu>
      )}
      <Choice
        label={C.size}
        value={String(asking.size)}
        options={SLOP_SIZES.map((n) => ({
          value: String(n),
          says: geometry(n),
        }))}
        onChoose={(n) => change({ size: n === "9" ? 9 : 15 })}
        across={across}
        disabled={disabled}
      />
      <Choice
        label={C.level}
        value={asking.level}
        options={SLOP_LEVELS.map((value) => ({ value, says: C[value] }))}
        onChoose={(level) => change({ level })}
        across={across}
        disabled={disabled}
      />
    </div>
  );
}
