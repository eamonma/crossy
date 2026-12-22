// A native menu of choices in the app's own field, so a phone opens its own picker.
import type { ComponentProps } from "react";
import { ChevronDownIcon } from "@radix-ui/react-icons";

export function Select(props: ComponentProps<"select">) {
  return (
    <span className="st-select">
      <select className="field" {...props} />
      <ChevronDownIcon aria-hidden />
    </span>
  );
}
