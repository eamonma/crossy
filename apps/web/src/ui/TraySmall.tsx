// A line over the reactions once its reader goes on solving (design/solve/ASKING.md A25, A27): small, beside the row
// where the line stood, until it is pressed and is the line again.
import type { ComponentProps } from "react";
import "./traySmall.css";

export function TraySmall(props: Omit<ComponentProps<"button">, "type">) {
  return (
    <button
      {...props}
      type="button"
      className="tray-small"
      // The board keeps the keyboard.
      onMouseDown={(e) => e.preventDefault()}
    />
  );
}
