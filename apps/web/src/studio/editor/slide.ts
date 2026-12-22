// A part of the phone's page that has just been given another place slides to it from where it was,
// in the time the system keyboard takes. Transforms only: the page is laid out once.
const MS = 280;
/** Off quickly and to rest slowly, as the system keyboard moves. */
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

export function slide(element: Element | null | undefined, from: number): void {
  if (
    element == null ||
    Math.abs(from) < 1 ||
    typeof element.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  element.animate(
    [{ transform: `translateY(${from}px)` }, { transform: "none" }],
    { duration: MS, easing: EASE },
  );
}
