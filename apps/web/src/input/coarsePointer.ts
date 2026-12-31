/** Whether the primary pointer is coarse (touch): the one thing the page asks about the device before
 *  anybody has touched it. False where matchMedia is missing, so an unknown device gets the desktop
 *  defaults. */
export function primaryPointerIsCoarse(): boolean {
  try {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches
    );
  } catch {
    return false;
  }
}
