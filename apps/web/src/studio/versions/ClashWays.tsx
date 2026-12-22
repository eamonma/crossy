// The two ways out of a clash, beside the line that says there was one.
import { useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import type { ClashWaysProps, Versions } from "../contracts";

const words = Copy.studioVersions.clash;

export function ClashWays({
  services,
  openSavedList,
  onSettled,
}: ClashWaysProps) {
  const { online } = services;
  return online === undefined ? null : (
    <Ways
      versions={online.versions}
      openSavedList={openSavedList}
      onSettled={onSettled}
    />
  );
}

function Ways({
  versions,
  openSavedList,
  onSettled,
}: {
  versions: Versions;
  /** The other copy is the one the list will show. */
  openSavedList: () => void;
  onSettled: () => void;
}) {
  const useIt = async (): Promise<void> => {
    await versions.chooseClash();
    await versions.use();
    const { stop, chosen } = versions.read();
    if (stop === null && chosen === null) onSettled();
    // What went wrong is said in the list.
    else openSavedList();
  };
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
        onClick={() => void useIt()}
      >
        {words.use}
      </Button>
    </>
  );
}
