// The party screen's sound choice, remembered on this screen: a screen that never chose starts
// with sound on, and plays nothing until someone presses a key or clicks (browsers hold sound back
// until then). Its key is Sound in the screen's row of controls (tv/Footlights.tsx).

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
