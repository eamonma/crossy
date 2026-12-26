// The way in: pages import this, never Crosstopher.tsx, so he and his plates load only where he
// appears. While his module loads the box holds its place, empty, so nothing shifts when he lands.
import { Suspense, lazy } from "react";
import { orNothing } from "../lib/orNothing";
import type { CrosstopherProps } from "./Crosstopher";

const Crosstopher = lazy(orNothing(() => import("./Crosstopher")));

export type { CrosstopherProps };

export function LazyCrosstopher(props: CrosstopherProps) {
  return (
    <Suspense
      fallback={
        <div
          className={props.className}
          style={{ position: "relative", ...props.style }}
          aria-hidden
        />
      }
    >
      <Crosstopher {...props} />
    </Suspense>
  );
}
