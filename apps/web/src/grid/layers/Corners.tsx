// Every corner on the grid, settled by the one rule (corners.ts). Features hand in claims; this draws
// the winners from the board's own glyph table.
import { Fragment, memo, useMemo } from "react";
import type { ReactNode } from "react";
import { resolveCorners, TYPE_FLOOR_PX } from "../corners";
import type { Claim, Glyphs } from "../corners";
import { useGrid } from "../GridHost";
import { useSource } from "../source";
import { xOf, yOf } from "../units";

interface CornersProps<Kind extends string> {
  claims: readonly Claim<Kind>[];
  glyphs: Glyphs<Kind>;
}

function CornersLayer<Kind extends string>({
  claims,
  glyphs,
}: CornersProps<Kind>): ReactNode {
  const { shape, scale } = useGrid();
  // The drawn size matters only when it carries some glyph's type across the floor, so a panel being
  // resized settles the corners again once or twice and not on every frame.
  const legible = useSource(
    scale,
    (px) => typesOf(glyphs).filter((type) => type * px >= TYPE_FLOOR_PX).length,
  );
  const settled = useMemo(
    () => resolveCorners(claims, glyphs, scale.read()),
    [claims, glyphs, scale, legible],
  );
  return settled.map((claim) => {
    const { corner, draw } = glyphs[claim.kind];
    return (
      <Fragment key={`${claim.square}-${corner}`}>
        {draw(xOf(shape, claim.square), yOf(shape, claim.square), claim)}
      </Fragment>
    );
  });
}

const typesOf = <Kind extends string>(glyphs: Glyphs<Kind>): number[] =>
  Object.values<Glyphs<Kind>[Kind]>(glyphs).flatMap(({ type }) =>
    type === undefined ? [] : type,
  );

export const Corners = memo(CornersLayer) as typeof CornersLayer;
