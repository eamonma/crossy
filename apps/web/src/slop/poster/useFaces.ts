// The poster's two faces. Its rows are measured, so nothing is cast before the faces are here.
import { useLayoutEffect, useState } from "react";
import { FONTS } from "../looks/kit/Metal";

/** A poster in some other face is better than none. */
const FACES_MS = 1500;

/** The faces have come, or are not waited for any longer. */
export function useFaces(): boolean {
  const [here, setHere] = useState(false);
  useLayoutEffect(() => {
    let live = true;
    const done = (): void => {
      if (live) setHere(true);
    };
    const timer = setTimeout(done, FACES_MS);
    void Promise.all(
      [FONTS.gold, FONTS.chrome].map((font) => document.fonts?.load(font)),
    ).then(done, done);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return here;
}
