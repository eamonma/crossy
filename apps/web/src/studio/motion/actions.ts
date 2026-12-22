// What the command menu offers about autofill's animation: replay the last run, choose what the grid
// shows, and how autofill works.
import { Copy } from "@crossy/copy/studio";
import type { ActionContext, StudioAction } from "../contracts";
import { AUTOFILL_ANIMATIONS } from "../contracts";
import { conductorOf } from "./conductor";

const words = Copy.studioMotion;

const conductorIn = ({ studio, services }: ActionContext) =>
  conductorOf({
    studio,
    session: services.autofill,
    preferences: services.preferences,
  });

export const motionActions = (): StudioAction[] => [
  {
    id: "autofill.replay",
    title: words.actions.replay,
    group: "fill",
    target: "grid",
    enabled({ services }) {
      const run = services.autofill.run.read();
      const can =
        run.status === "ended" && run.replayable && run.placed && !run.stale;
      return can || words.actions.nothingToReplay;
    },
    run: (context) => conductorIn(context).replay(),
  },
  ...AUTOFILL_ANIMATIONS.map((animation): StudioAction => ({
    id: `autofill.animation.${animation}`,
    title: words.actions.animation({ name: words.animation[animation] }),
    group: "fill",
    target: "layout",
    enabled: () => true,
    checked: ({ services }) =>
      services.preferences.read().autofillAnimation === animation,
    run: ({ services }) =>
      services.preferences.set({ autofillAnimation: animation }),
  })),
  {
    id: "autofill.explain",
    title: words.explain.title,
    group: "fill",
    target: "layout",
    enabled: () => true,
    run: (context) => conductorIn(context).explaining.set(true),
  },
];
