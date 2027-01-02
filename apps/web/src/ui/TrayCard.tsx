// The card of whatever lies over the reactions of a room (ui/RoomTray.tsx): a call, somebody asking, a vote to check, a
// lost connection. One height and one look, so the row reads as one place that changed its words.
import { cn } from "@/lib/utils";

export function TrayCard({ className, ...rest }: React.ComponentProps<"div">) {
  return (
    <div
      {...rest}
      className={cn(
        "pointer-events-auto flex h-10.5 w-full items-center rounded-3 border border-border bg-panel text-ui shadow-sm",
        className,
      )}
    />
  );
}
