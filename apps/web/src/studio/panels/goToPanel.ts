// The way from a row in one panel to another panel. A row never adds a panel to a layout: where the
// layout has it, it comes forward, and where it does not, the step that has it opens.
import type { PanelId, PanelProps, StepId } from "../contracts";

const STEP_WITH = {
  themeEntries: "theme",
  clues: "clues",
  problems: "review",
} as const satisfies Partial<Record<PanelId, StepId>>;

export function goToPanel(
  { layout, form }: Pick<PanelProps, "layout" | "form">,
  panel: keyof typeof STEP_WITH,
  step: StepId = STEP_WITH[panel],
): void {
  // On a phone every panel has a tab.
  if (form === "desktop" && !layout.read().panels.includes(panel))
    layout.select(step);
  // Even in its own step it may be folded away or closed.
  layout.show(panel);
}
