// What a click on the grid does: in the top bar on a computer, over the letter keys on a phone.
import { Copy } from "@crossy/copy/studio";
import { SegmentedOption, SegmentedTrack } from "@/components/ui/segmented";
import { useSession } from "../contracts";
import type { StudioStore, Tool } from "../contracts";

const words = Copy.studio.editor;

export function ToolSwitch({
  studio,
  inToolbar = null,
}: {
  studio: StudioStore;
  /** In a toolbar the arrows go from button to button, and choose nothing: whether Tab stops here
   * is the toolbar's to say. */
  inToolbar?: { readonly stop: boolean } | null;
}) {
  const tool = useSession(studio.session, (s) => s.tool);
  const set = (next: Tool): void => studio.session.set({ tool: next });
  const tools: readonly Tool[] = ["select", "blackSquares"];
  return (
    <SegmentedTrack
      role="radiogroup"
      aria-label={words.tool.label}
      className={inToolbar === null ? undefined : "mr-1"}
      onKeyDown={(e) => {
        if (inToolbar !== null) return;
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const next = tool === "select" ? "blackSquares" : "select";
        set(next);
        e.currentTarget
          .querySelector<HTMLElement>(`[data-tool="${next}"]`)
          ?.focus();
      }}
    >
      {tools.map((one) => (
        <SegmentedOption
          key={one}
          chosen={tool === one}
          role="radio"
          data-tool={one}
          aria-checked={tool === one}
          tabIndex={tool === one && inToolbar?.stop !== false ? 0 : -1}
          onClick={() => set(one)}
        >
          {words.tool[one]}
        </SegmentedOption>
      ))}
    </SegmentedTrack>
  );
}
