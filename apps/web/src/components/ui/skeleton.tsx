import { cn } from "@/lib/utils";

/** The system's one skeleton recipe (styles.css): a quiet sand block that fades in after a
 * short delay, with a slow shimmer that stays static under prefers-reduced-motion. Always
 * hidden from assistive tech: the loading region around it carries `aria-busy` and the label
 * (docs/design/loading.md). Replaces the CLI's animate-pulse gray. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      {...props}
      aria-hidden
      className={cn("skeleton skeleton-shimmer", className)}
    />
  );
}

/**
 * One line of text that has not arrived: a bar inside a box exactly one line of the real text
 * tall. Pass the real text's type class (`text-body`, `font-display text-title`) as `className`, so
 * font-size and line-height come from the type scale and the loaded line lands on the same
 * box; `bar` sizes the bar (usually a width). The box comes from a real line box (a
 * non-breaking space), not a hand-measured height: a bar as tall as the font-size alone stands
 * short of the line by the leading.
 */
function SkeletonText({
  className,
  bar,
  ...props
}: React.ComponentProps<"div"> & { bar?: string }) {
  return (
    <div
      data-slot="skeleton-text"
      {...props}
      aria-hidden
      className={cn("flex items-center", className)}
    >
      <span className="w-0 overflow-hidden">{"\u00A0"}</span>
      <Skeleton className={cn("h-[0.75em] rounded-2", bar)} />
    </div>
  );
}

export { Skeleton, SkeletonText };
