// A phone's row of tabs under the grid: the letter keys, then every panel. It is the same row
// whatever layout a computer last used. It scrolls sideways, and the tab in use is kept in sight.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import { Tab, Tabs } from "@/components/ui/tabs";
import type { PanelId, PhoneTab } from "../contracts";
import type { Rect } from "../layout/solve";
import { panelTab } from "../panels";
import { at } from "./onDesk";

/** Look has a tab for whoever has that step, before Review, which is where the work ends. */
const LOOK = "look";
type Place = PhoneTab | typeof LOOK;

export function PhoneTabs({
  tabs,
  current: panel,
  at: place,
  look,
  onSelect,
}: {
  tabs: readonly PanelId[];
  current: PhoneTab;
  /** Absent in the Look step, which puts the row where it goes. */
  at?: Rect;
  look?: { readonly open: boolean; readonly onOpen: () => void } | undefined;
  onSelect: (tab: PhoneTab) => void;
}) {
  const all: readonly Place[] = [
    "keyboard",
    ...tabs.flatMap((tab): readonly Place[] =>
      tab === "problems" && look !== undefined ? [LOOK, tab] : [tab],
    ),
  ];
  const current: Place = look?.open === true ? LOOK : panel;
  const select = (tab: Place): void =>
    tab === LOOK ? look?.onOpen() : onSelect(tab);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current
      ?.querySelector(`[data-tab="${current}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <div
      className="st-phone-tabs"
      style={place === undefined ? undefined : at(place)}
    >
      <Tabs
        ref={row}
        aria-label={Copy.studio.editor.tools}
        className="flex-none"
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by === undefined) return;
          e.preventDefault();
          const next =
            all[(all.indexOf(current) + by + all.length) % all.length]!;
          select(next);
          e.currentTarget
            .querySelector<HTMLElement>(`[data-tab="${next}"]`)
            ?.focus();
        }}
      >
        {all.map((tab) => (
          <Tab
            key={tab}
            selected={tab === current}
            data-tab={tab}
            className="min-w-(--grid-touch-target) flex-none"
            onClick={() => select(tab)}
          >
            {tab === "keyboard"
              ? Copy.studio.editor.keyboard
              : tab === LOOK
                ? Copy.studioLook.step
                : panelTab(tab)}
          </Tab>
        ))}
      </Tabs>
    </div>
  );
}
