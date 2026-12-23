// Slop's mascot, moving. Each pose has a motion of its own in slop.css, a few frames a second as a
// drawn thing moves. Still, he holds the pose. He is a picture: what he is doing is always said in words
// beside him.
import { POSES } from "./poses";
import type { Pose } from "./poses";
import { cn } from "@/lib/utils";

const lastOf = (points: string): readonly [number, number] => {
  const [x = 0, y = 0] = points.split(" ").map(Number).slice(-2);
  return [x, y];
};

function Legs({
  legs,
  part,
}: {
  legs: readonly string[];
  part: "legs" | "stride";
}) {
  return (
    <g data-part={part}>
      {legs.map((points) => (
        <polyline key={points} points={points} />
      ))}
      {legs.map((points) => {
        const [x, y] = lastOf(points);
        return <ellipse key={points} cx={x + 4} cy={y} rx={9} ry={4} />;
      })}
    </g>
  );
}

export function Mascot({
  pose,
  still = false,
  flip = false,
  className,
}: {
  pose: Pose;
  /** Holds the pose: less motion was asked for. */
  still?: boolean;
  flip?: boolean;
  className?: string;
}) {
  const drawn = POSES[pose];
  const [x, y, turn] = drawn.body;
  const wide = drawn.eyes === "wide" ? 11 : 9;
  const down = drawn.eyes === "down" ? 3 : 0;
  return (
    <span
      aria-hidden
      data-pose={pose}
      data-still={still || undefined}
      data-flip={flip || undefined}
      className={cn("slop-mascot", className)}
    >
      <svg viewBox="0 0 120 160">
        {drawn.desk === true && (
          <path
            className="slop-solid"
            d="M58 128h60v5h-60zM64 133h4v19h-4zM108 133h4v19h-4z"
          />
        )}
        <g className="slop-limbs">
          <Legs legs={drawn.legs} part="legs" />
          {drawn.stride !== undefined && (
            <Legs legs={drawn.stride} part="stride" />
          )}
          {drawn.holds !== "note" &&
            drawn.arms.map((points) => (
              <polyline key={points} data-part="arm" points={points} />
            ))}
        </g>
        {drawn.pen !== undefined && (
          <line
            data-part="pen"
            x1={drawn.pen[0]}
            y1={drawn.pen[1]}
            x2={drawn.pen[2]}
            y2={drawn.pen[3]}
          />
        )}
        {drawn.holds === "square" && (
          <rect data-part="load" x={36} y={2} width={48} height={28} />
        )}
        <g transform={`translate(${x} ${y}) rotate(${turn})`}>
          <g data-part="body">
            <rect
              className="slop-solid"
              x={-26}
              y={-26}
              width={52}
              height={52}
              rx={8}
            />
            {drawn.eyes === "shut" ? (
              <path data-part="lids" d="M-15 -4q6 6 12 0M5 -4q6 6 12 0" />
            ) : (
              drawn.eyes !== "none" && (
                <>
                  <g className="slop-eyes">
                    <circle cx={-9} cy={-4} r={wide} />
                    <circle cx={12} cy={-4} r={wide} />
                  </g>
                  <g data-part="pupils">
                    <circle cx={-7} cy={-4 + down} r={4} />
                    <circle cx={14} cy={-4 + down} r={4} />
                  </g>
                </>
              )
            )}
          </g>
        </g>
        {/* The note faces him, and its back is all anyone else sees. */}
        {drawn.holds === "note" && (
          <g data-part="note">
            <rect x={39} y={80} width={44} height={32} rx={1.5} />
            <g className="slop-limbs">
              {drawn.arms.map((points) => (
                <polyline key={points} points={points} />
              ))}
            </g>
          </g>
        )}
      </svg>
    </span>
  );
}
