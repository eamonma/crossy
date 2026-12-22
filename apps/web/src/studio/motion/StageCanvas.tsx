// The canvas over the board while something is drawn there. It asks the drawing for the next frame
// and paints it, so nothing in React renders while it plays.
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPainter } from "./paint";
import type { Drawing } from "./conductor";

export function StageCanvas({
  drawing,
  leaving,
  onGone,
}: {
  drawing: Drawing;
  /** The board under it holds the same picture now: fade away. */
  leaving: boolean;
  onGone?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (canvas === null) return;
    const context = canvas.getContext("2d");
    if (context === null) return;
    const painter = createPainter(context, { whole: drawing.whole });
    let last: number | null = null;
    let frame = requestAnimationFrame(function draw(now) {
      drawing.tick(last === null ? 0 : now - last);
      last = now;
      painter.draw(drawing.scene);
      frame = requestAnimationFrame(draw);
    });
    // Another look, or another theme, while it plays.
    const looks = new MutationObserver(painter.refresh);
    looks.observe(document.documentElement, { attributes: true });
    return () => {
      cancelAnimationFrame(frame);
      looks.disconnect();
    };
  }, [drawing]);

  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => gone.current?.(), 260);
    return () => clearTimeout(timer);
  }, [leaving]);

  return <canvas ref={ref} className="st-stage" data-leaving={leaving} />;
}
