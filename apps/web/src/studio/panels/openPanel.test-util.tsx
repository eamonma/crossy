// One panel, open on a small puzzle, with the real store, session and filler and a short word list.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  createAutofillSession,
  createSearchedPuzzles,
} from "@crossy/studio-desk";
import type {
  NewPuzzleOptions,
  PanelProps,
  StudioServices,
} from "../contracts";
import {
  drawing,
  drawn,
  fakeLayout,
  fakeServices,
  fakeStudio,
  testClock,
} from "../contracts/fakes";
import { smallFill } from "../fill/hostWorker.test-util";

/** CAT ORE WED, and what reads down it: COW ARE TED. */
export const SMALL = ["CAT", "ORE", "WED", "COW", "ARE", "TED"];

export async function openPanel(
  Component: ComponentType<PanelProps>,
  {
    rows = ["...", "...", "..."],
    words = SMALL,
    crude = [],
    options = {},
    form = "desktop",
    services: over = {},
    layout = fakeLayout,
  }: {
    rows?: readonly string[];
    words?: Parameters<typeof smallFill>[0];
    crude?: readonly string[];
    options?: Partial<NewPuzzleOptions>;
    form?: PanelProps["form"];
    services?: Partial<StudioServices>;
    layout?: PanelProps["layout"];
  } = {},
) {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  // Nothing is laid out here, so nothing could say a panel can be seen.
  Object.assign(globalThis, { ResizeObserver: undefined });
  const studio = fakeStudio(drawn(rows, options));
  const fill = smallFill(words, crude);
  const device = fakeServices({ fill, ...over });
  const session = createAutofillSession({
    studio,
    fill: device.fill,
    searched: createSearchedPuzzles(null),
    preferences: device.preferences,
    ownWords: device.ownWords,
    clock: testClock(Date.now),
    newSeed: () => 1,
  });
  const services: StudioServices = { ...device, autofill: session };
  const close = session.open();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <TooltipProvider>
        <Component {...{ studio, services, layout, form }} />
      </TooltipProvider>,
    ),
  );

  /** Wait for something the filler has to answer first. */
  const until = async (seen: () => unknown): Promise<void> => {
    for (let i = 0; i < 200; i += 1) {
      if (seen()) return;
      await act(async () => new Promise((done) => setTimeout(done, 5)));
    }
    throw new Error(`It never came. On screen: ${host.textContent}`);
  };
  const buttons = () => [
    ...document.querySelectorAll<HTMLButtonElement>("button, [role=switch]"),
  ];
  const named = (element: Element): string =>
    element.getAttribute("aria-label") ?? element.textContent ?? "";
  const button = (name: string | RegExp): HTMLButtonElement | undefined =>
    buttons().find((b) =>
      typeof name === "string" ? named(b) === name : name.test(named(b)),
    );
  return {
    studio,
    session,
    services,
    host,
    until,
    button,
    text: () => host.textContent ?? "",
    looks: () => drawing(studio.read().document),
    press: async (name: string | RegExp) => {
      const found = button(name);
      if (found === undefined)
        throw new Error(`No button ${String(name)}: ${host.textContent}`);
      await act(async () => found.click());
    },
    type: async (field: HTMLInputElement, value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    },
    act: (work: () => void) => act(async () => work()),
    close: async () => {
      await act(async () => root.unmount());
      close();
      host.remove();
    },
  };
}
export type OpenPanel = Awaited<ReturnType<typeof openPanel>>;
