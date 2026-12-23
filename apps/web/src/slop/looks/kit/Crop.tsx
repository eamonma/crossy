import { useState } from "react";
import type { CSSProperties } from "react";
import { PICTURES, srcOf } from "./pictures";
import type { PictureName } from "./pictures";

/** One part of a poster, whole. A picture that does not come leaves no empty frame. */
export function Crop({
  of,
  className = "",
  style,
}: {
  of: PictureName;
  className?: string;
  style?: CSSProperties;
}) {
  const [lost, setLost] = useState(false);
  const { w, h } = PICTURES[of];
  if (lost) return null;
  return (
    <span
      className={`art-crop ${className}`}
      style={
        {
          aspectRatio: `${w} / ${h}`,
          "--painted": `${w}px`,
          ...style,
        } as CSSProperties
      }
    >
      <img
        src={srcOf(of)}
        width={w}
        height={h}
        alt=""
        draggable={false}
        decoding="async"
        onError={() => setLost(true)}
      />
    </span>
  );
}
