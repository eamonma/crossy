// The small bespoke vocabulary that has no shadcn/ui equivalent: the dashed rule as a
// first-class Divider (the system's structural device, not a generic <hr>), the uppercase
// micro-label, the participant AvatarStack (built on shadcn's Avatar/AvatarFallback), and the
// wordmark. Buttons, panels/cards, badges, popovers, dialogs, and menus now live in
// src/components/ui/* (shadcn/ui, themed to Sand + Gold in styles.css); this file only keeps
// what shadcn does not provide.
import type { ReactNode } from "react";
import { Suspense, lazy, useState, useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/web";
import { headerBlink } from "../crosstopher/joinBlink";
import { roomLamp } from "../crosstopher/roomLamp";
import { orNothing } from "../lib/orNothing";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const MarkEyes = lazy(orNothing(() => import("../crosstopher/MarkEyes")));

/** Join class names, dropping falsy entries. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** The dashed rule: the system's primary structural device (audit section 2). */
export function Divider({
  variant = "dashed",
  className,
}: {
  variant?: "dashed" | "solid";
  className?: string;
}) {
  return (
    <hr
      className={cx(
        "border-0 border-t w-full",
        variant === "dashed"
          ? "border-dashed border-border-dashed"
          : "border-border",
        className,
      )}
    />
  );
}

/** The dashed rule with a word or two set in it, where a page offers one thing or another. Drawn for the
 * eye: a screen reader hears the two things. */
export function WordedRule({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <Divider className="m-0 flex-1" />
      <span className="text-caption text-text-subtle">{children}</span>
      <Divider className="m-0 flex-1" />
    </div>
  );
}

/**
 * A signed-in page's name, the masthead: the one place a page sets the display serif, regular
 * weight at the masthead size. Everything under it is sans (TOKENS.md, Type).
 */
export function PageTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h1
      className={cn(
        "m-0 font-display text-masthead font-normal text-text",
        className,
      )}
    >
      {children}
    </h1>
  );
}

/**
 * Uppercase micro-label with the caps tracking token: the one eyebrow/caption recipe (ACROSS /
 * DOWN, "You're invited", "Complete"). One size, one weight, tinted per context via className
 * (uses cn/tailwind-merge so a color override cleanly replaces the default, never competes
 * with it).
 */
export function CapsLabel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "text-caption font-semibold uppercase text-text-muted",
        "tracking-[var(--tracking-caps)]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface StackMember {
  userId: string;
  /** The full display name, for anywhere the member is named: the roster rows, the kick
   * confirm, the chip tooltip. The stack's chip itself renders only `initial`. */
  name: string;
  /** `initialOf` the name. */
  initial: string;
  /**
   * The opaque avatar URL, or null (PROTOCOL.md §4). When present the chip renders the image; while
   * it loads, on a load error, or when null it falls back to the initial. Radix's Avatar.Image ->
   * Avatar.Fallback swap gives that behavior for free, so null never breaks the render.
   */
  avatarUrl: string | null;
  color: string;
  connected: boolean;
  role: "host" | "solver" | "spectator";
}

/**
 * Overlapping chips for who is here, capped with a +N count. Self reads gold; each chip
 * carries the panel-colored ring that separates it from its neighbors (not shadcn's
 * AvatarGroup default of ring-background: the stack sits on the panel face, not the page).
 *
 * Display rule: connected members always show; a disconnected member shows (dimmed) only when
 * it holds host or solver, so historical guest spectators do not pile up as permanent ghosts.
 * Self is always kept, connected or not. The remainder past `max` collapses into a quiet +N.
 *
 * `compact` is the room toolbar on a phone: below `sm` the cap drops to three faces, and to
 * two under 360px, each with its own +N, so the row keeps its time and title. CSS picks the
 * tier (nothing measured, so no first-paint jump); every tier's count renders, one shows.
 */
export function AvatarStack({
  members,
  selfId = null,
  max = 5,
  compact = false,
}: {
  members: readonly StackMember[];
  selfId?: string | null;
  max?: number;
  compact?: boolean;
}) {
  const visible = members.filter(
    (m) =>
      m.connected ||
      m.role === "host" ||
      m.role === "solver" ||
      m.userId === selfId,
  );
  const shown = visible.slice(0, max);
  // Each tier: its cap, and the classes that show its +N only at its widths. Literal class
  // strings, so Tailwind's scanner sees them.
  const tiers = compact
    ? [
        { cap: max, only: "max-sm:hidden" },
        { cap: Math.min(max, 3), only: "hidden min-[22.5rem]:max-sm:inline" },
        { cap: Math.min(max, 2), only: "hidden max-[22.5rem]:inline" },
      ]
    : [{ cap: max, only: "" }];
  const faceHidden = (i: number): string | false =>
    compact && (i >= 3 ? "max-sm:hidden" : i === 2 && "max-[22.5rem]:hidden");
  return (
    <div className="flex items-center">
      <div className="flex">
        {shown.map((m, i) => (
          <Avatar
            key={m.userId}
            size="sm"
            title={m.name}
            className={cx(
              "ring-2 ring-panel",
              // The 6px overlap as a leading margin, not space-x: a face hidden at the end
              // of the row would otherwise leave its neighbor's trailing pull behind.
              i > 0 && "-ml-1.5",
              !m.connected && "opacity-55",
              faceHidden(i),
            )}
          >
            {m.avatarUrl !== null && <AvatarImage src={m.avatarUrl} alt="" />}
            <AvatarFallback
              className={
                m.userId === selfId
                  ? "bg-gold-4 text-gold-11"
                  : "bg-sand-4 text-sand-11"
              }
            >
              {m.initial}
            </AvatarFallback>
          </Avatar>
        ))}
      </div>
      {tiers.map(
        ({ cap, only }, i) =>
          visible.length > cap && (
            <span
              key={i}
              className={cx(
                "ml-2 text-caption font-medium text-text-muted tabular-nums",
                only,
              )}
            >
              {Copy.room.overflow({ count: visible.length - cap })}
            </span>
          ),
      )}
    </div>
  );
}

/**
 * The Crossy mark: Crosstopher asleep. The iOS icon is him awake, a 3D render; under 64px
 * the identity draws him flat and asleep, and his shut eyes are too thin to draw, so the
 * mark is a tilted ink square in front of the gold cell. Light is his ink glaze on the
 * gold. Dark adds moonlight: a lit copy of him sits behind, raised and turned a hair, so
 * one sliver of bone shows along his top edge, in place of any outline. Flat fills, no
 * glint. Canonical geometry lives in docs/design/logo/generate.py (the asleep mark),
 * which checks this component for drift; edit both. The gold is the icon's rendered
 * #D9A43A, deliberately not the UI's gold-9 token.
 *
 * The gold cell is the room's lamp (crosstopher/roomLamp.ts): in a signed-in room it goes grey
 * while the room is reconnecting and relights when it is back (`.crossy-lamp`, styles.css). He
 * stays asleep through it.
 *
 * A friend joining the room is the one thing that wakes him here (crosstopher/joinBlink.ts): his
 * eyes open over the face (`data-mark-face`), blink once and close, about a second, drawn by
 * MarkEyes, which loads only then. The mark itself never changes.
 */
function AsleepMark() {
  const lamp = useSyncExternalStore(
    roomLamp.subscribe,
    roomLamp.get,
    () => "lit" as const,
  );
  const beat = useSyncExternalStore(
    headerBlink.subscribe,
    headerBlink.get,
    () => 0,
  );
  const cut = useSyncExternalStore(
    headerBlink.subscribe,
    headerBlink.cutBeat,
    () => 0,
  );
  // A beat that began before this mark mounted is not its to play; one a finish cut short ends.
  const [played, setPlayed] = useState(beat);
  const blinking = beat > played && beat !== cut;
  return (
    <span className="relative block w-full h-full">
      <MarkFace lamp={lamp} />
      {blinking && (
        <Suspense fallback={null}>
          <MarkEyes key={beat} onDone={() => setPlayed(beat)} />
        </Suspense>
      )}
    </span>
  );
}

function MarkFace({ lamp }: { lamp: "lit" | "out" }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 32 32"
      className="w-full h-full block"
      data-lamp={lamp}
    >
      {/* eslint-disable shadcn/no-raw-colors -- the mark's brand colours are the icon's rendered values, deliberately not UI tokens (docs/design/logo). */}
      <rect
        className="crossy-lamp"
        x="13.7"
        y="6.5"
        width="18"
        height="18"
        rx="3.06"
        transform="rotate(4 22.7 15.5)"
        fill="#D9A43A"
      />
      <rect
        className="dark:hidden"
        data-mark-face
        x="0.6"
        y="5.4"
        width="23.2"
        height="23.2"
        rx="3.944"
        transform="rotate(-5 12.2 17)"
        fill="#17161A"
      />
      <g className="hidden dark:block">
        <rect
          x="0.4747"
          y="4.2468"
          width="23.2"
          height="23.2"
          rx="3.944"
          transform="rotate(-6.2 12.0747 15.8468)"
          fill="#EDEAE2"
        />
        <rect
          data-mark-face
          x="0.6"
          y="5.4"
          width="23.2"
          height="23.2"
          rx="3.944"
          transform="rotate(-5 12.2 17)"
          fill="#0C0B10"
        />
      </g>
      {/* eslint-enable shadcn/no-raw-colors */}
    </svg>
  );
}

/**
 * The brand lockup: the asleep mark, gap, serif wordmark. Mark holds still, wordmark
 * tucks. The canonical recipe (docs/design/logo): mark 24, gap 6, display serif
 * semibold at 18 (size * 0.75), tracking -0.00625em, boxes center-aligned.
 */
export function Logo({
  size = 24,
  withName = true,
  mark = true,
}: {
  size?: number;
  withName?: boolean;
  /** False while he is on the page itself (one Crosstopher per screen): the wordmark alone. */
  mark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-text">
      {mark && (
        <span
          className="inline-flex items-center justify-center shrink-0"
          style={{ width: size, height: size }}
          role="img"
          aria-label={Copy.common.appName}
        >
          <AsleepMark />
        </span>
      )}
      {withName && (
        <span
          className="font-display font-semibold leading-none tracking-[-0.00625em]"
          style={{ fontSize: size * 0.75 }}
        >
          {Copy.common.appName}
        </span>
      )}
    </span>
  );
}
