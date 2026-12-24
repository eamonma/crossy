// What has been on so far. A wait has a few real steps, and a step can take half a minute, so each is
// played as scenes of a few seconds. A scene says nothing of how far the puzzle is: another comes while a
// step goes on, and a step that goes on long turns to its quiet cards.
import { useEffect, useState } from "react";
import type { WaitScreen } from "@crossy/protocol";
import { isOver } from "../say";
import type { Scene, Step } from "./look";
import { useAwake } from "./useAwake";

export const SCENE_MS = 5_400;
/** From this scene of a step on, every other one is quiet. */
const QUIET_FROM = 3;
const MAKING = ["finding", "placing", "writing", "checking", "ready"] as const;
/** How much somebody who comes in late has missed. */
const MISSED: Readonly<Record<string, number>> = {
  finding: 2,
  placing: 3,
  writing: 4,
  checking: 2,
};

/** The step a line stands for. How a puzzle came to nothing is one step, whatever the reason. */
export const stepOf = (line: WaitScreen["line"]): Step =>
  isOver(line) ? "over" : (line as Step);

function add(
  scenes: readonly Scene[],
  step: Step,
  before = false,
): readonly Scene[] {
  const inStep = scenes.filter((scene) => scene.step === step).length;
  const quiet =
    step !== "ready" &&
    step !== "over" &&
    inStep >= QUIET_FROM &&
    (inStep - QUIET_FROM) % 2 === 0;
  const suit = quiet ? "quiet" : step;
  const n = scenes.filter((scene) => scene.suit === suit).length;
  return [...scenes, { step, suit, n, inStep, before }];
}

/** For a screen that has just come in: the steps before this one are over, and leave what they left. */
export function scenesFrom(step: Step): readonly Scene[] {
  let scenes: readonly Scene[] = [];
  for (const past of MAKING.slice(
    0,
    Math.max(0, MAKING.indexOf(step as never)),
  ))
    for (let i = 0; i < MISSED[past]!; i += 1) scenes = add(scenes, past, true);
  return add(scenes, step);
}

/** One more scene of the step that is on, or the first of the next. */
export function nextScene(
  scenes: readonly Scene[],
  step: Step,
): readonly Scene[] {
  const last = scenes.at(-1)!.step;
  if (last === step) return add(scenes, step);
  // A step that came and went between two answers still leaves something.
  let all = scenes;
  const [from, to] = [
    MAKING.indexOf(last as never),
    MAKING.indexOf(step as never),
  ];
  for (const past of from === -1 || to === -1 ? [] : MAKING.slice(from + 1, to))
    all = add(all, past);
  return add(all, step);
}

/** The scenes of an ask, as this screen has watched it. */
export function useScenes(
  askId: string,
  step: Step,
  still: boolean,
): readonly Scene[] {
  const [state, setState] = useState(() => ({
    askId,
    scenes: scenesFrom(step),
  }));
  let now = state;
  if (now.askId !== askId) now = { askId, scenes: scenesFrom(step) };
  else if (now.scenes.at(-1)!.step !== step)
    now = { askId, scenes: nextScene(now.scenes, step) };
  // Taken in during the render that brings it, so no picture is a step behind the line.
  if (now !== state) setState(now);
  const awake = useAwake();
  const { scenes } = now;
  // With less motion a step is one scene, whole.
  const goes = awake && !still && step !== "ready" && step !== "over";
  useEffect(() => {
    if (!goes) return;
    const timer = setTimeout(
      () =>
        setState((was) =>
          was.askId === askId
            ? { askId, scenes: nextScene(was.scenes, step) }
            : was,
        ),
      SCENE_MS,
    );
    return () => clearTimeout(timer);
  }, [goes, askId, step, scenes]);
  return scenes;
}
