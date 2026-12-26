// A crew's puzzle that is still being made has no pattern to show, so this is what stands for it. It is
// Slop's to draw, and Slop's code is loaded only for somebody who has one.
import { Suspense, lazy } from "react";
import { orNothing } from "../lib/orNothing";

const StillMark = lazy(orNothing(() => import("../slop/StillMark")));

export function MakingMark() {
  return (
    <span className="crew-making-mark" aria-hidden>
      <Suspense fallback={null}>
        <StillMark />
      </Suspense>
    </span>
  );
}
