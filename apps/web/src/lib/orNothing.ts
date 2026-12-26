// A drawing that loads when it is wanted: him in the header, the wake at a finish. A tab left open across
// a deploy asks for a file that is gone, and a room must not go blank for want of a drawing. Without it
// nothing is drawn.
import type { ComponentType } from "react";

export const orNothing =
  <P>(load: () => Promise<{ default: ComponentType<P> }>) =>
  (): Promise<{ default: ComponentType<P> }> =>
    load().catch(() => ({ default: () => null }));
