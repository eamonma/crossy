// A phone's row of tabs under the grid: the letter keys, then every panel. It is the same row
// whatever layout a computer last used. It scrolls sideways, and the tab in use is kept in sight.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import type { PanelId } from "../contracts";
import { PHONE_TABS } from "../layout/phoneRoom";
import { panelTab } from "../panels";

export type PhoneTab = PanelId | "keyboard";

export function PhoneTabs({
  tabs,
  current,
  top,
  onSelect,
}: {
  tabs: readonly PanelId[];
  current: PhoneTab;
  top: number;
  onSelect: (tab: PhoneTab) => void;
}) {
  const all: readonly PhoneTab[] = ["keyboard", ...tabs];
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
      style={{ top, height: PHONE_TABS }}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (by === undefined) return;
        e.preventDefault();
        const next =
          all[(all.indexOf(current) + by + all.length) % all.length]!;
        onSelect(next);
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
          onClick={() => onSelect(tab)}
        >
          {tab === "keyboard" ? Copy.studio.editor.keyboard : panelTab(tab)}
        </button>
      ))}
    </div>
  );
}
