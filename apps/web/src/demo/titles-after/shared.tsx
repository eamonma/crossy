// Prototype, throwaway: what every titles-after direction shares. The room the harness stands up,
// finding the production board and room in the DOM (so no production file changes), the people's
// names and colours, and one title's moment played again on its own.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Puzzle } from "../../domain/types";
import { closingLine } from "../../endgame/titles/reader";
import type { SaidTitle } from "../../endgame/titles/reader";
import { RevealStage } from "../../endgame/titles/RevealStage";
import { againScene } from "../../endgame/titles/scene";
import { buildSequence } from "../../endgame/titles/sequence";
import "../../endgame/titles/reveal.css";
import type { StackMember } from "../../ui/primitives";

export interface ProtoBits {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  readonly members: readonly StackMember[];
  readonly writers: ReadonlyMap<number, string>;
  readonly titles: readonly SaidTitle[];
  readonly nameOf: (id: string) => string;
  readonly colorOf: (id: string | null) => string;
  readonly dark: boolean;
  readonly reduced: boolean;
  readonly solo: boolean;
  /** Draw a dashed ring on each title's last tile: the spot a porcelain animal will take. */
  readonly animals: boolean;
  /** Play one title's moment again; the index is into `titles`. */
  readonly play: (index: number) => void;
  /** The title whose moment is playing, or -1. */
  readonly playing: number;
}

export const ProtoContext = createContext<ProtoBits | null>(null);

export function useProto(): ProtoBits {
  const bits = useContext(ProtoContext);
  if (bits === null) throw new Error("titles-after: no ProtoContext");
  return bits;
}

/** A production node found by selector, kept current as the room re-renders. */
export function useNode(selector: string): HTMLElement | null {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => {
      const el = document.querySelector<HTMLElement>(selector);
      setNode((prev) => (prev === el ? prev : el));
    };
    find();
    const obs = new MutationObserver(find);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [selector]);
  return node;
}

/** An element's size, live. */
export function useSize(node: HTMLElement | null): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!node) return;
    const ro = new ResizeObserver(() =>
      setSize({ w: node.clientWidth, h: node.clientHeight }),
    );
    ro.observe(node);
    setSize({ w: node.clientWidth, h: node.clientHeight });
    return () => ro.disconnect();
  }, [node]);
  return size;
}

/** The last tile of a title's deed: where its porcelain animal will stand. */
export const lastTile = (t: SaidTitle): number | null => t.cells.at(-1) ?? null;

/** The people a title names, in its order. */
export function namesOf(t: SaidTitle, nameOf: (id: string) => string): string {
  return listOf(t.userIds.map(nameOf));
}

/** "Mara", "Mara and Ivo", "Mara, Ivo and Sena". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** A dashed ring on every title's last tile, over the board: the animals' reserved spots. */
export function AnimalSpots({ cols, rows }: { cols: number; rows: number }) {
  const { titles, animals } = useProto();
  if (!animals) return null;
  return (
    <svg
      className="ta-spots"
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {titles.map((t, i) => {
        const cell = lastTile(t);
        if (cell === null) return null;
        return (
          <rect
            key={i}
            x={(cell % cols) + 0.12}
            y={Math.floor(cell / cols) + 0.12}
            width={0.76}
            height={0.76}
            rx={0.18}
          />
        );
      })}
    </svg>
  );
}

/**
 * One title's moment, played again on this page and nothing else: the shipped stage (Anvil, the
 * deed lifting as bisque, the name glazing) for that title alone, cut before the curtain call and
 * the closing line. A click or Escape steps out, as the full reveal allows.
 */
export function Moment({
  index,
  onDone,
}: {
  index: number;
  onDone: () => void;
}) {
  const bits = useProto();
  const room = useNode('[data-testid="endgame"]');
  const title = bits.titles[index];
  const cast = useMemo(() => bits.members.map((m) => m.userId), [bits.members]);
  const seq = useMemo(() => {
    if (!title) return null;
    const scene = againScene(bits.solo);
    return buildSequence({
      titles: [title],
      solo: bits.solo,
      beat: scene.beat,
      first: 0.3,
      closing: closingLine(bits.solo),
      cast,
      nameOf: bits.nameOf,
    });
  }, [title, bits.solo, bits.nameOf, cast]);
  const [t, setT] = useState(0);
  const end = seq ? seq.cards[0]!.end + 0.5 : 0;
  useEffect(() => {
    if (!seq) return;
    const start = performance.now();
    let id = 0;
    const tick = () => {
      const now = (performance.now() - start) / 1000;
      setT(now);
      if (now >= end) onDone();
      else id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [seq, end, onDone]);
  if (!seq || !room) return null;
  return createPortal(
    <div className="ta-moment" data-ending={t > end - 0.35 ? "" : undefined}>
      <RevealStage
        seq={seq}
        t={t}
        reduced={bits.reduced}
        form="page"
        self={null}
        puzzle={bits.puzzle}
        letters={bits.letters}
        writers={bits.writers}
        nameOf={bits.nameOf}
        colorOf={bits.colorOf}
        onSkip={onDone}
      />
    </div>,
    room,
  );
}
