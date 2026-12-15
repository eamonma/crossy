// The TV's sound control: quiet words in the corner opposite Leave, saying the state the sound is
// in. A real button, so a TV remote reaches it with its arrows and presses it with OK. The choice
// is remembered on this screen; a screen that never chose starts with sound on, and plays nothing
// until someone presses a key or clicks (browsers hold sound back until then).
import { Copy } from "@crossy/copy/web";
import type { Ref } from "react";
import "./sound.css";

const KEY = "crossy.party.sound";

type Store = Pick<Storage, "getItem" | "setItem">;

const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;

export function readSoundPref(s: Store | undefined = local()): boolean {
  try {
    return s?.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeSoundPref(
  on: boolean,
  s: Store | undefined = local(),
): void {
  try {
    s?.setItem(KEY, on ? "on" : "off");
  } catch {
    // A screen that cannot remember asks again next time.
  }
}

export function SoundControl({
  on,
  onToggle,
  ref,
}: {
  on: boolean;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="tv-sound"
      data-on={on || undefined}
      onClick={onToggle}
    >
      {on ? Copy.party.sound.on : Copy.party.sound.off}
    </button>
  );
}
