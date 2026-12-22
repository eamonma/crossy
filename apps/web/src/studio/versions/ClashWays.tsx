// The two ways out of a clash, beside the line that says there was one.
import { useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import type { ClashWaysProps, Versions } from "../contracts";

const words = Copy.studioVersions.clash;

export function ClashWays({ services, openSavedList }: ClashWaysProps) {
  const { online } = services;
  return online === undefined ? null : (
    <Ways versions={online.versions} openSavedList={openSavedList} />
  );
}

function Ways({
  versions,
  openSavedList,
}: {
  versions: Versions;
  /** The other copy is the one the list will show. */
  openSavedList: () => void;
}) {
  const { busy } = useSyncExternalStore(versions.subscribe, versions.read);
  return (
    <>
      <Button
        variant="secondary"
        disabled={busy !== null}
        onClick={() => {
          openSavedList();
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
