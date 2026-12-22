// The two ways out of a clash, beside the line that says there was one.
import { useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import type { PuzzleOnline } from "../contracts";

const words = Copy.studioVersions.clash;

export function ClashWays({
  online: { versions },
  onCompare,
}: {
  online: PuzzleOnline;
  /** Open the list of versions: the other copy is the one it will show. */
  onCompare: () => void;
}) {
  const { busy } = useSyncExternalStore(versions.subscribe, versions.read);
  return (
    <>
      <Button
        variant="secondary"
        disabled={busy !== null}
        onClick={() => {
          onCompare();
          void versions.chooseClash();
        }}
      >
        {words.compare}
      </Button>
      <Button
        variant="secondary"
        disabled={busy !== null}
        onClick={() => void versions.chooseClash().then(() => versions.use())}
      >
        {words.use}
      </Button>
    </>
  );
}
