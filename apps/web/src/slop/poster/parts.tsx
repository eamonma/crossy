// What stands on the poster at either size: the picture behind the words, the ways to say more, and how many
// characters there are.
import { useState } from "react";
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { COUNT_FROM } from "../asking";
import { Art } from "../looks/Art";
import { Crop } from "../looks/kit/Crop";
import { Rays } from "../looks/kit/Rays";
import type { Poster } from "./usePoster";

const C = Copy.slop.ask;
const VAGUE = [
  ["with", C.vagueWith],
  ["in", C.vagueIn],
  ["but", C.vagueBut],
] as const;

export function Picture() {
  const [broken, setBroken] = useState(false);
  return broken ? null : (
    <Art at="poster" broke={() => setBroken(true)}>
      <Rays count={72} tones={4} />
      <Crop of="sun" />
    </Art>
  );
}

export function More({ poster: { ask, more, add } }: { poster: Poster }) {
  return (
    more && (
      <div className="sp-more ph-no-capture">
        {VAGUE.map(([joiner, label]) => (
          <button
            key={joiner}
            type="button"
            // The field keeps the keyboard.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => add(joiner)}
          >
            {label({ words: ask.asking.words.trim() })}
          </button>
        ))}
      </div>
    )
  );
}

export function Count({ count }: { count: number }) {
  return (
    count > COUNT_FROM && (
      <p className="sp-count" data-over={count > SLOP_WORDS_MAX || undefined}>
        {C.count({ count, max: SLOP_WORDS_MAX })}
      </p>
    )
  );
}

/** Always there, so a count that resets under an open page is announced. */
export function Left({ line }: { line: string | null }) {
  return (
    <p className="sr-only" role="status">
      {line}
    </p>
  );
}
