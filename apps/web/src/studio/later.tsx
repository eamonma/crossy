// Parts of the Studio that do not show at first come in files of their own, so the grid is there
// sooner. They are fetched as soon as the page is quiet, before anyone asks, since a tab can stay
// open past an update that takes the old files away. A part that did not come says so.
import { useEffect, useReducer, useState } from "react";
import type { ComponentType } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const words = Copy.studio.notLoaded;
const missing = new Set<() => Promise<unknown>>();

/** Fetch every part that is not here yet. Returns how to call it off. */
export function fetchTheRest(): () => void {
  const run = (): void => missing.forEach((get) => void get().catch(noted));
  // Safari has no idle callback.
  if (typeof window.requestIdleCallback !== "function") {
    const timer = setTimeout(run, 1500);
    return () => clearTimeout(timer);
  }
  const id = window.requestIdleCallback(run, { timeout: 4000 });
  return () => window.cancelIdleCallback(id);
}
// It is asked for again, and says so then, when someone opens it.
const noted = (): void => {};

function later<P extends object>(
  load: () => Promise<ComponentType<P>>,
  Missing: ComponentType<P>,
): ComponentType<P> {
  let Part: ComponentType<P> | null = null;
  const get = async (): Promise<void> => {
    Part ??= await load();
    missing.delete(get);
  };
  missing.add(get);
  return function Later(props: P) {
    const [failed, setFailed] = useState(false);
    const [, here] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
      if (Part !== null) return;
      let left = false;
      get().then(
        () => !left && here(),
        () => !left && setFailed(true),
      );
      return () => {
        left = true;
      };
    }, []);
    if (Part !== null) return <Part {...props} />;
    return failed ? <Missing {...props} /> : null;
  };
}

/** A panel. */
export const laterPanel = <P extends object>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> => later(load, NotLoaded);

interface Box {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
/** A dialog. It is not asked for until it is first opened, and stays from then on. */
export function laterDialog<P extends Box>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> {
  const Part = later<P>(load, MissingDialog);
  return function LaterDialog(props: P) {
    const [asked, setAsked] = useState(false);
    if (props.open && !asked) setAsked(true);
    return asked ? <Part {...props} /> : null;
  };
}

const reload = (): void => window.location.reload();

/** In the place of a part that did not come, or broke. */
export function NotLoaded() {
  return (
    <div className="flex flex-col items-start gap-3 p-4 text-ui" role="alert">
      <p className="m-0">{words.body}</p>
      <Button variant="secondary" size="lg" onClick={reload}>
        {words.reload}
      </Button>
    </div>
  );
}

function MissingDialog({ open, onOpenChange }: Box) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{words.body}</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button size="lg" onClick={reload}>
            {words.reload}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
