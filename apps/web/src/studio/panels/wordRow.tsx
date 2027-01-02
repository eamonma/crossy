// What a word is in any list of them: its letters, and the button that takes it out of the running.
import type { ReactNode } from "react";
import { CircleBackslashIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { cx } from "../../ui/primitives";

export const WordLetters = ({ children }: { children: ReactNode }) => (
  <span className="min-w-0 flex-1 font-mono font-medium tracking-caps wrap-anywhere">
    {children}
  </span>
);

/** Over the end of the row's last line, so that a score stays where the other scores are. It is there
 * while the row is pointed at, or has the keyboard (panels.css). */
export function ExcludeButton({
  word,
  disabled,
  oneLine = false,
  onExclude,
}: {
  word: string;
  disabled: boolean;
  /** The row has one line, with its score at the end. */
  oneLine?: boolean;
  onExclude: () => void;
}) {
  const name = Copy.studioWords.fill.exclude({ word });
  return (
    <span
      className={cx(
        "sw-word-more absolute bottom-0.5 rounded-3 bg-fill-gold-strong",
        oneLine ? "right-5" : "-right-1",
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label={name}
        title={name}
        disabled={disabled}
        onClick={onExclude}
      >
        <CircleBackslashIcon aria-hidden />
      </Button>
    </span>
  );
}
