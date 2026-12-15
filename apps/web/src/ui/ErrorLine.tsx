// One calm sentence that says what went wrong, in the danger colour and marked with an icon, so it
// never rests on colour alone (WCAG 1.4.1). Used by the sign-in controls, their dialog and the
// name step. The text wraps anywhere, so a long address quoted in it never widens the page.
import type { ReactNode } from "react";
import { CircleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function ErrorLine({
  children,
  role = "status",
  className,
}: {
  children: ReactNode;
  /** `alert` where the error must interrupt (a refused name); `status` otherwise. */
  role?: "status" | "alert";
  className?: string;
}) {
  return (
    <p
      role={role}
      className={cn(
        "m-0 flex items-start gap-1.5 text-start text-ui text-danger-text",
        className,
      )}
    >
      <CircleAlertIcon aria-hidden className="mt-[3px] size-3.5 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
