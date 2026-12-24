// What the frame draws around one cell of a layout: the handle on a lone panel, the row of tabs over
// several, a collapsed panel's name, and a collapsed column's rail of names.
import type { KeyboardEvent, ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import type { PanelId } from "../contracts";
import type { SolvedCell } from "../layout/solve";
import { panelTab, panelTitle } from "../panels";
import { at } from "./onDesk";

const words = Copy.studio.panel;

/** Open the menu a press or a right click asked for. The menu's own button opens on a press, which
 * here may turn into a drag, so it is opened the way the keyboard does it. */
const openMenuIn = (part: HTMLElement): void => {
  const button = part.matches('[aria-haspopup="menu"]')
    ? part
    : part.querySelector<HTMLElement>('[aria-haspopup="menu"]');
  button?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
};
export function CellChrome({
  cell,
  top,
  tight,
  rightSide,
  handle,
  menuFor,
  onFront,
  onExpand,
  onPressStrip,
}: {
  cell: SolvedCell;
  top: number;
  tight: boolean;
  rightSide: boolean;
  handle: (id: PanelId) => object;
  menuFor: (id: PanelId, trigger: ReactNode) => ReactNode;
  onFront: (id: PanelId) => void;
  onExpand: (id: PanelId) => void;
  onPressStrip: (id: PanelId, e: React.PointerEvent) => void;
}) {
  const names = cell.tabs.map(panelTitle).join(", ");
  if (cell.state === "rail")
    return (
      <div
        className="st-rail"
        data-side={rightSide ? "right" : "left"}
        style={at(cell, top)}
      >
        {cell.tabs.map((id) => (
          <button
            key={id}
            type="button"
            className="st-rail-name"
            data-handle={id}
            disabled={tight}
            title={tight ? words.tooNarrow : undefined}
            aria-label={words.expand({ panels: panelTitle(id) })}
            onClick={() => onExpand(id)}
          >
            {panelTitle(id)}
          </button>
        ))}
      </div>
    );
  if (cell.state === "collapsed")
    return (
      <button
        type="button"
        className="st-collapsed"
        data-handle={cell.on}
        style={at(cell, top)}
        aria-expanded={false}
        aria-label={words.expand({ panels: names })}
        onClick={() => onExpand(cell.on)}
      >
        {cell.tabs.map(panelTitle).join(" · ")}
      </button>
    );
  if (!cell.named)
    return (
      <div
        className="st-handle"
        style={{
          left: Math.round(cell.x + cell.w / 2),
          top: Math.round(cell.y + top),
        }}
      >
        {menuFor(
          cell.on,
          <button
            type="button"
            className="st-handle-grip"
            aria-label={words.handle({ panel: panelTitle(cell.on) })}
            {...handle(cell.on)}
            onClick={(e) => openMenuIn(e.currentTarget)}
            onContextMenu={(e) => {
              e.preventDefault();
              openMenuIn(e.currentTarget);
            }}
          />,
        )}
      </div>
    );
  const step = (e: KeyboardEvent, from: PanelId): void => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by === undefined || cell.tabs.length < 2) return;
    e.preventDefault();
    const i = cell.tabs.indexOf(from) + by + cell.tabs.length;
    onFront(cell.tabs[i % cell.tabs.length]!);
  };
  return (
    <div
      className="st-strip"
      style={{ ...at(cell, top), height: undefined }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onPressStrip(cell.on, e);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenuIn(e.currentTarget);
      }}
    >
      <div role="tablist" aria-label={words.tabs} className="st-tabs">
        {cell.tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="st-tab"
            aria-selected={id === cell.on}
            tabIndex={id === cell.on ? 0 : -1}
            // A short name has the whole one behind it.
            title={
              cell.tabs.length > 1 && panelTab(id) !== panelTitle(id)
                ? panelTitle(id)
                : undefined
            }
            onClick={() => onFront(id)}
            onKeyDownCapture={(e) => step(e, id)}
            {...handle(id)}
          >
            {cell.tabs.length > 1 ? panelTab(id) : panelTitle(id)}
          </button>
        ))}
      </div>
      {menuFor(
        cell.on,
        <button
          type="button"
          className="st-more"
          aria-label={words.menu({ panel: panelTitle(cell.on) })}
        />,
      )}
    </div>
  );
}
