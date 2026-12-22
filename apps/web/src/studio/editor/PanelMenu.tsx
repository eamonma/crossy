// The menu on every panel. Everything a drag can do is here too, so dragging is never the only way.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PanelId } from "../contracts";
import {
  addPanel,
  closePanel,
  collapsePanel,
  dock,
  movesFor,
  placeOf,
  resetSize,
} from "../layout/format";
import type { Layout } from "../layout/format";
import type { LayoutStore } from "../layout/layoutStore";
import { BOOK, PANELS, panelTitle } from "../panels";

const words = Copy.studio.panel;
/** One press of Make wider. */
const STEP = 48;

export function PanelMenu({
  id,
  layouts,
  canSize,
  onMove,
  onNudge,
  onChange,
  onClosed,
  onMaximize,
  children,
}: {
  id: PanelId;
  layouts: LayoutStore;
  canSize: { width: boolean; height: boolean };
  onMove: () => void;
  onNudge: (axis: "width" | "height", by: number) => void;
  onChange: (next: Layout | null, about: PanelId, said: string) => void;
  onClosed: () => void;
  onMaximize: (on: boolean) => void;
  children: ReactNode;
}) {
  const { layout, maximized, editing } = layouts.read();
  const max = maximized === id;
  const hidden = PANELS.filter((panel) => placeOf(layout, panel.id) === null);
  /** Sizing keeps the menu open: it is pressed more than once. */
  const size = (axis: "width" | "height", by: number, label: string) => (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault();
        onNudge(axis, by);
      }}
    >
      {label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-52"
        align="center"
        collisionPadding={8}
        onCloseAutoFocus={(e) => {
          // Moving with the keys has already taken focus.
          if (document.activeElement?.closest(".st-move") != null)
            e.preventDefault();
        }}
      >
        <DropdownMenuItem
          disabled={max || movesFor(layout, id).length === 0}
          onSelect={onMove}
        >
          {words.move}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onMaximize(!max)}>
          {max ? words.restore : words.maximize}
        </DropdownMenuItem>
        {id !== "grid" && !max && (
          <DropdownMenuItem
            onSelect={() =>
              onChange(
                collapsePanel(layout, id),
                id,
                Copy.studio.said.collapsed({ panel: panelTitle(id) }),
              )
            }
          >
            {words.collapse}
          </DropdownMenuItem>
        )}
        {id !== "grid" && (
          <DropdownMenuItem
            onSelect={() => {
              if (layouts.change(closePanel(layout, id))) onClosed();
            }}
          >
            {words.close}
          </DropdownMenuItem>
        )}
        {!max && (canSize.width || canSize.height) && <DropdownMenuSeparator />}
        {!max && canSize.width && (
          <>
            {size("width", STEP, words.wider)}
            {size("width", -STEP, words.narrower)}
          </>
        )}
        {!max && canSize.height && (
          <>
            {size("height", STEP, words.taller)}
            {size("height", -STEP, words.shorter)}
          </>
        )}
        {!max && resetSize(layout, id) !== null && (
          <DropdownMenuItem
            onSelect={() => layouts.change(resetSize(layout, id))}
          >
            {words.resetSize}
          </DropdownMenuItem>
        )}
        {!max && hidden.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{words.add}</DropdownMenuLabel>
            {hidden.map((panel) => (
              <DropdownMenuItem
                key={panel.id}
                onSelect={() =>
                  onChange(
                    (id === "grid"
                      ? null
                      : dock(layout, panel.id, { kind: "tab", ref: id })) ??
                      addPanel(layout, panel.id, BOOK),
                    panel.id,
                    Copy.studio.said.added({ panel: panel.title }),
                  )
                }
              >
                {panel.title}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {!editing && !max && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => layouts.edit(true)}>
              {Copy.studio.layout.edit}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
