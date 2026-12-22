// The bar's way to publishing. It says where the puzzle stands and only ever leads to Review, where
// the pressing is done.
import { CheckIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import type { PuzzleOnline, StudioStore } from "../contracts";
import { useStanding } from "./standing";
import type { Standing } from "./standing";
import "./publishing.css";

const words = Copy.studioPublish;
const SAYS: readonly (readonly [Standing, string])[] = [
  ["notPublished", words.publish.action],
  ["published", words.published.now],
  ["changed", words.published.publishChanges],
];

export function PublishButton({
  studio,
  online,
  waits,
  onClick,
}: {
  studio: StudioStore;
  online: PuzzleOnline | undefined;
  /** Something is in the way, or Review is open with the filled button at its foot. */
  waits: boolean;
  onClick: () => void;
}) {
  const { standing } = useStanding(studio, online);
  return (
    <Button
      variant={waits || standing === "published" ? "secondary" : "default"}
      size="lg"
      aria-label={SAYS.find(([one]) => one === standing)![1]}
      onClick={onClick}
    >
      {/* Every label is laid out in one place, so the button is as wide whatever it says and the
          steps beside it stay where they are. */}
      <span className="sp-standing">
        {SAYS.map(([one, label]) => (
          <span key={one} aria-hidden={one !== standing || undefined}>
            {one === "published" && <CheckIcon />}
            {label}
          </span>
        ))}
      </span>
    </Button>
  );
}
