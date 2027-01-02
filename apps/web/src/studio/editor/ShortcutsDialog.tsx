// The Studio's keyboard shortcuts: the keys the grid itself takes, what a mouse does there, then
// every command that has a key, from the commands themselves.
import { useId, useMemo } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Keycap } from "../../reactions/Keycap";
import {
  DIGITS,
  LETTERS,
  SHELL_CHORDS,
  isMacPlatform,
} from "../../shortcuts/chords";
import { GROUP_ORDER, titleOf } from "@crossy/studio-desk";
import { capsOf } from "../actions/rows";
import { words } from "../actions/words";
import type { ActionContext, KeyBinding, StudioAction } from "../contracts";
import { SectionHead } from "../parts/Head";

const say = words.keys;
const solving = Shared.keyboard.shortcut;
const key = (...names: string[]): KeyBinding[] =>
  names.map((name) => ({ key: name }));
const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

/** What the grid's own key map does (`studioKeys` of @crossy/studio-desk). */
const IN_GRID: readonly (readonly [string, readonly KeyBinding[]])[] = [
  [say.type, key(LETTERS, DIGITS)],
  [say.move, key(...ARROWS)],
  [say.nextEntry, key("Tab")],
  [say.previousEntry, [{ key: "Tab", shift: true }]],
  [say.ends, key("Home", "End")],
  [say.clearSquare, key("Backspace", "Delete")],
  [solving.space, key(" ")],
  [say.extend, ARROWS.map((name) => ({ key: name, shift: true as const }))],
  [say.menu, [{ key: "ContextMenu" }, { key: "F10", shift: true }]],
];
const WITH_A_MOUSE: readonly (readonly [string, string])[] = [
  [say.dragDoes, say.drag],
  [say.shiftClickDoes, say.shiftClick],
  [say.rightClickDoes, say.rightClick],
  [say.shiftRightClickDoes, say.shiftRightClick],
];
/** A command's name when the list is not about any one entry or area. */
const NAMES: Readonly<Record<string, string>> = {
  "locks.entry": words.lockEntry,
  "locks.area": words.lockArea,
};

export function ShortcutsDialog({
  open,
  onOpenChange,
  context,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: ActionContext;
  actions: readonly StudioAction[];
}) {
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{words.shortcuts}</DialogTitle>
        </DialogHeader>
        <div className="st-keys">
          <Group title={say.grid}>
            {IN_GRID.map(([does, bindings]) => (
              <Row key={does} does={does}>
                <Keys bindings={bindings} mac={mac} />
              </Row>
            ))}
          </Group>
          <Group title={say.pointer}>
            {WITH_A_MOUSE.map(([does, how]) => (
              <Row key={does} does={does}>
                <span className="text-caption text-text-muted">{how}</span>
              </Row>
            ))}
          </Group>
          {GROUP_ORDER.map((group) => {
            const rows = listed(actions).filter((a) => a.group === group);
            return rows.length === 0 ? null : (
              <Group key={group} title={Copy.studio.actions.group[group]}>
                {rows.map((action) => (
                  <Row
                    key={action.id}
                    does={NAMES[action.id] ?? titleOf(action, context)}
                  >
                    <Keys bindings={action.keys!} mac={mac} />
                  </Row>
                ))}
              </Group>
            );
          })}
          <Group title={words.tools.label}>
            <Row does={say.commandMenu}>
              <Keys bindings={[SHELL_CHORDS.commandMenu]} mac={mac} />
            </Row>
            <Row does={solving.sidebar}>
              <Keys bindings={[SHELL_CHORDS.sidebar]} mac={mac} />
            </Row>
            <Row does={solving.settings}>
              <Keys bindings={[SHELL_CHORDS.settings]} mac={mac} />
            </Row>
          </Group>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const keyId = ({ key: name, mod, shift, alt }: KeyBinding): string =>
  [mod, shift, alt, name].join();
/** Commands with a key. Of several that share one and act on the same thing, such as Autofill grid
 * and Stop autofill, the first speaks for them all. */
export function listed(actions: readonly StudioAction[]): StudioAction[] {
  const seen = new Set<string>();
  return actions.filter(({ keys, target }) => {
    const [first] = keys ?? [];
    if (first === undefined) return false;
    const id = `${target} ${keyId(first)}`;
    return !seen.has(id) && seen.add(id) !== undefined;
  });
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <SectionHead id={id}>{title}</SectionHead>
      <ul>{children}</ul>
    </section>
  );
}

function Row({ does, children }: { does: string; children: ReactNode }) {
  return (
    <li>
      <span>{does}</span>
      <span className="st-keys-caps">{children}</span>
    </li>
  );
}

function Keys({
  bindings,
  mac,
}: {
  bindings: readonly KeyBinding[];
  mac: boolean;
}) {
  const all = bindings.map((binding) => capsOf(binding, mac));
  return (
    <>
      <span className="sr-only">
        {all.map((caps) => caps.join(" ")).join(", ")}
      </span>
      {all.map((caps, i) => (
        <span key={i} className="inline-flex gap-1" aria-hidden>
          {caps.map((cap, n) => (
            <Keycap
              key={n}
              size="md"
              className={/^[^\x20-\x7e]$/.test(cap) ? "font-sans text-ui" : ""}
            >
              {cap}
            </Keycap>
          ))}
        </span>
      ))}
    </>
  );
}
