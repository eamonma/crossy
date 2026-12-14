// <Crosstopher>: Crossy's character, live. His body and room are renders from his own Blender
// scene; his eyes are drawn from the scene's maths (rig.ts). Load it through LazyCrosstopher so a
// page without him pays nothing: this module, the rig and his plates arrive only when he mounts.
//
// What he is drawn on is a plate set, by name (plates/<name>/manifest.json carries its pictures and
// the camera that places his eyes): `stub` (him in his cell with the gold next door, Next door's
// Still variant), `tile` (him alone, square on: a board's black square) and `scene-tall` and
// `scene-wide` (the signed-out pages' Scene, him baked into the plate) ship here, and a new crop is
// a new folder. `flat` is no set: eyes only, over a flat face the caller draws.
// Decorative unless given a label. Reduce Motion: he follows no pointer and never blinks,
// and an expression changes at once.
import type { CSSProperties, RefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import { useTheme } from "../ui/useTheme";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { plateSet } from "./plates";
import type { ExprName } from "./rig";
import { Stage, addStage, decoded, plateUrls, wake } from "./stage";
import type { LampState, Theme } from "./stage";

export interface CrosstopherProps {
  /** The plate set by name, or `flat`. Default `stub`. */
  set?: string;
  /** Light or dark; follows the app's theme when absent. */
  theme?: Theme;
  /** The gold next door: lit (`on`), flaring (`bright`), or no cell there at all (`gone`), where
   * the set has those plates. */
  lamp?: LampState;
  expression?: ExprName;
  /** What he looks at: a page point or an element. Absent, his expression's own gaze: the gold. */
  attend?:
    { x: number; y: number; reach?: number } | RefObject<Element | null> | null;
  /** A gaze vector to hold (x right, z up, each -1..1); wins over `attend`. */
  gaze?: readonly [number, number] | null;
  /** `true`, Next door's behaviour: he looks at the pointer (a mouse, or a touch where it lands),
   * and back after a moment's stillness. `"hold"`, the Scene's: he looks at the mouse wherever
   * it is on the page and stays on it while it rests, and looks back only when it leaves the
   * window; touches are not followed. */
  followPointer?: boolean | "hold";
  /** The flat face's ink (the pupil is the face showing through). */
  ink?: string;
  /** Where the plate sits when the box is another shape (object-position); the set's own by default. */
  align?: readonly [number, number];
  /** A label makes him an image to assistive tech; without one he is decorative. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/** The grout each plate was composited on: the box's colour before (and around) the plate. */
const GROUT: Record<Theme, string> = { light: "#D6D2C8", dark: "#0B0A10" };
const ATTENTION_MS = 1400;
const LAMP_MS = 900;

function isRef(a: CrosstopherProps["attend"]): a is RefObject<Element | null> {
  return a !== null && a !== undefined && "current" in a;
}

export default function Crosstopher({
  set = "stub",
  theme,
  lamp = "on",
  expression = "watching",
  attend = null,
  gaze = null,
  followPointer = false,
  ink,
  align: alignProp,
  label,
  className,
  style,
}: CrosstopherProps) {
  const plates = useMemo(
    () => (set === "flat" ? null : (plateSet(set) ?? null)),
    [set],
  );
  const align = alignProp ?? plates?.manifest.align ?? [0.5, 0.5];
  const hasPlate = !!plates?.urls.light.plate;
  const appTheme = useTheme().theme;
  const t: Theme = theme ?? appTheme;
  const reduce = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plateRef = useRef<HTMLImageElement>(null);
  const glowRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<Stage | null>(null);
  // The latest props, for effects that must not re-run on every render.
  const latest = useRef({ expression, reduce, t, ink });
  latest.current = { expression, reduce, t, ink };

  // One stage per canvas and plate set.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = new Stage(canvas, plates, {
      theme: latest.current.t,
      expression: latest.current.expression,
      reduce: latest.current.reduce,
      ...(latest.current.ink !== undefined && { ink: latest.current.ink }),
    });
    stageRef.current = s;
    const remove = addStage(s);
    const ro = new ResizeObserver(() => s.resize());
    ro.observe(canvas);
    s.resize();
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) s.visible = e.isIntersecting;
      wake();
    });
    io.observe(canvas);
    return () => {
      remove();
      ro.disconnect();
      io.disconnect();
      stageRef.current = null;
    };
  }, [plates]);

  const [ax, ay] = align;
  useEffect(() => {
    if (stageRef.current) stageRef.current.align = [ax, ay];
  }, [ax, ay]);

  // The pictures: decoded first, then the plate and his body swap in the same task. No crossfade.
  const gone = lamp === "gone";
  useEffect(() => {
    let live = true;
    const urls = plateUrls(plates, t, gone ? "gone" : "on");
    void Promise.all([
      urls.plate ? decoded(urls.plate) : null,
      urls.body ? decoded(urls.body) : null,
    ]).then(([plate, body]) => {
      const s = stageRef.current;
      if (!live || !s) return;
      if (plate && plateRef.current) plateRef.current.src = plate.src;
      s.setLook(t, ink);
      s.setBody(body);
      s.draw();
      wake();
      if (urls.glow)
        void decoded(urls.glow).then((g) => {
          if (live && glowRef.current) glowRef.current.src = g.src;
        });
    });
    return () => {
      live = false;
    };
  }, [plates, t, gone, ink]);

  useEffect(() => {
    stageRef.current?.setExpression(expression);
    wake();
  }, [expression]);

  useEffect(() => {
    stageRef.current?.setReduce(reduce);
    wake();
  }, [reduce]);

  // Where he looks: a held gaze, else the pointer (briefly, when following; for as long as it
  // rests, when holding), else `attend`, else his own. Re-aimed whenever the props change.
  const held = useRef<{ x: number; y: number } | null>(null);
  const rest = useRef<() => void>(() => {});
  rest.current = () => {
    const s = stageRef.current;
    if (!s) return;
    if (gaze) s.gaze(gaze);
    else if (held.current) s.attend(held.current);
    else if (isRef(attend)) s.attend({ element: attend.current });
    else s.attend(attend);
    wake();
  };
  useEffect(() => {
    rest.current();
  });

  useEffect(() => {
    if (!followPointer || reduce || gaze) return;
    const hold = followPointer === "hold";
    let idle: number | undefined;
    const notice = (x: number, y: number): void => {
      if (hold) held.current = { x, y };
      stageRef.current?.attend({ x, y });
      wake();
      window.clearTimeout(idle);
      if (!hold) idle = window.setTimeout(() => rest.current(), ATTENTION_MS);
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerType === "mouse") notice(e.clientX, e.clientY);
    };
    const down = (e: PointerEvent): void => {
      if (!hold && e.pointerType !== "mouse") notice(e.clientX, e.clientY);
    };
    // Holding: the page may scroll under a resting mouse, and the mouse may leave the window.
    const scroll = (): void => {
      if (held.current) notice(held.current.x, held.current.y);
    };
    const leave = (e: PointerEvent): void => {
      if (e.pointerType !== "mouse" || e.relatedTarget !== null) return;
      held.current = null;
      rest.current();
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true });
    if (hold) {
      window.addEventListener("scroll", scroll, { passive: true });
      window.addEventListener("pointerout", leave, { passive: true });
    }
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("pointerout", leave);
      window.clearTimeout(idle);
      held.current = null;
    };
  }, [followPointer, reduce, gaze]);

  const fill: CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "block",
    pointerEvents: "none",
  };
  const plateStyle: CSSProperties = {
    ...fill,
    objectFit: "cover",
    objectPosition: `${align[0] * 100}% ${align[1] * 100}%`,
  };
  const a11y = label
    ? { role: "img" as const, "aria-label": label }
    : { "aria-hidden": true as const };

  return (
    <div
      className={className}
      data-crosstopher={set}
      style={{
        position: "relative",
        overflow: "hidden",
        userSelect: "none",
        ...(hasPlate && { background: GROUT[t] }),
        ...style,
      }}
      {...a11y}
    >
      {hasPlate && (
        <>
          <img ref={plateRef} alt="" draggable={false} style={plateStyle} />
          <img
            ref={glowRef}
            alt=""
            draggable={false}
            style={{
              ...plateStyle,
              opacity: lamp === "bright" ? 1 : 0,
              transition: `opacity ${reduce ? 200 : LAMP_MS}ms ease-in-out`,
              display: gone ? "none" : "block",
            }}
          />
        </>
      )}
      <canvas ref={canvasRef} style={fill} />
    </div>
  );
}
