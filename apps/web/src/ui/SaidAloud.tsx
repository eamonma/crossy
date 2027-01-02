// What a screen reader hears of the lines over a room's reactions, quietly and after the person's own typing
// (design/solve/FLARE.md F18). Each has a place of its own that is there before there is anything to say, so that
// nothing is missed and one does not read another out again.
export function SaidAloud({
  of,
}: {
  of: readonly { readonly announce: string | null }[];
}) {
  return of.map(({ announce }, i) => (
    <p key={i} className="sr-only" aria-live="polite">
      {announce}
    </p>
  ));
}
