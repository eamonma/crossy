// A phone's row of tabs under the grid: the letter keys, then every panel. It is the same row
// whatever layout a computer last used. It scrolls sideways, and the tab in use is kept in sight.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import type { PanelId, PhoneTab } from "../contracts";
import type { Rect } from "../layout/solve";
import { panelTab } from "../panels";
import { at } from "./onDesk";

/** Look has a tab for whoever has that step, before Review, which is where the work ends. */
const LOOK = "look";
type Tab = PhoneTab | typeof LOOK;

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
  const all: readonly Tab[] = [
    "keyboard",
    ...tabs.flatMap((tab): readonly Tab[] =>
      tab === "problems" && look !== undefined ? [LOOK, tab] : [tab],
    ),
  ];
  const current: Tab = look?.open === true ? LOOK : panel;
  const select = (tab: Tab): void =>
    tab === LOOK ? look?.onOpen() : onSelect(tab);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current
      ?.querySelector(`[data-tab="${current}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={Copy.studio.editor.tools}
      className="st-phone-tabs"
      style={place === undefined ? undefined : at(place)}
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
        <button
          key={tab}
          type="button"
          role="tab"
          data-tab={tab}
          className="st-tab"
          aria-selected={tab === current}
          tabIndex={tab === current ? 0 : -1}
          onClick={() => select(tab)}
        >
          {tab === "keyboard"
            ? Copy.studio.editor.keyboard
            : tab === LOOK
              ? Copy.studioLook.step
              : panelTab(tab)}
        </button>
      ))}
    </div>
  );
}
