// Stars, seals and ribbons, with something short shouted on them.
import { useMemo } from "react";

export const BURST_KINDS = ["star", "red", "seal", "ribbon", "tag"] as const;
export type BurstKind = (typeof BURST_KINDS)[number];

const star = (points: number, inner: number): string =>
  Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? 50 : 50 * inner;
    const a = (i * Math.PI) / points;
    return `${(50 + r * Math.sin(a)).toFixed(2)},${(50 - r * Math.cos(a)).toFixed(2)}`;
  }).join(" ");
const STAR = star(18, 0.82);
const SEAL = star(40, 0.94);

export function Burst({ text, kind }: { text: string; kind: BurstKind }) {
  const rows = useMemo(() => {
    const lines: string[] = [];
    for (const word of text.split(" ")) {
      const last = lines.at(-1);
      if (last !== undefined && (last + word).length < 9)
        lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  }, [text]);
  if (kind === "ribbon" || kind === "tag")
    return (
      <span className="art-burst" data-kind={kind}>
        <b>{text}</b>
      </span>
    );
  const longest = Math.max(...rows.map((row) => row.length), 4);
  const font = Math.min(88 / (longest * 0.56), 66 / rows.length, 25);
  const shape = kind === "seal" ? SEAL : STAR;
  return (
    <span className="art-burst" data-kind={kind}>
      <svg viewBox="0 0 100 100">
        <polygon className="shade" points={shape} transform="translate(0 4)" />
        <polygon className="edge" points={shape} />
        <polygon
          className="face"
          points={shape}
          transform="translate(3.5 3.5) scale(.93)"
        />
        {kind === "seal" && <circle className="ring" cx="50" cy="50" r="39" />}
        <g transform="rotate(-9 50 50)">
          {rows.map((row, i) => (
            <text
              key={i}
              x="50"
              y={50 + font * 0.34 + (i - (rows.length - 1) / 2) * font * 1.02}
              fontSize={font}
            >
              {row}
            </text>
          ))}
        </g>
      </svg>
    </span>
  );
}
