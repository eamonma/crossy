// The signed-out pages' shell, the "Scene" (docs/design/brand.md, 2026-12-13): Crosstopher's plate
// bleeds to the edge, across the top of a phone and down the left half of a wide window, and the
// page stands on the ground beside it. The header is the wordmark alone, since he is already on the
// screen (one Crosstopher per screen). The landing, the invite and the email link page wear it;
// which plate and how much of a phone it takes is sceneFor (plate.ts). A room that won't open is
// the Lost Plinth's page (ui/arrivals/LostPlinth.tsx), which shares this header and foot.
//
// The still, his eyes baked in the watching expression, is the first paint, and the whole of him on
// touch and under Reduce Motion. With a mouse the live component lands
// over it: the same room with his eyes off (crosstopher/plates/scene-*) and his eyes drawn on a
// canvas, following the mouse anywhere on the page. His body never moves. It loads lazily and stays
// transparent until its plate is decoded, then covers the still with the same picture and the same
// eyes: one opaque layer at all times, no crossfade.
import {
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { MoonIcon, SunIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LazyCrosstopher } from "../../crosstopher/LazyCrosstopher";
import { useReducedMotion } from "../settings/useReducedMotion";
import { useTheme } from "../useTheme";
import type { Theme } from "../themeModel";
import {
  FINE_POINTER_QUERY,
  PLATE_TOP,
  SPLIT_QUERY,
  STACK_QUERY,
  liveSetFor,
  plateSources,
  sceneFor,
  type Band,
  type LiveSet,
  type PlateState,
  type ScenePage,
} from "./plate";

/** The grout each mode's render sits on: what shows while the picture loads. */
const GROUND: Record<Theme, string> = { light: "#D6D2C8", dark: "#0B0A10" };

/** A phone's top, per band. From sm up (a portrait tablet) the plate is at least half as tall as
 *  it is wide; side by side it is the left column's full height, held while the page scrolls. */
const BAND: Record<Band, string> = {
  full: "h-[42svh] min-h-[13rem] max-h-[26rem] [@media(max-height:40rem)]:h-[32svh] [@media(max-height:40rem)]:min-h-[10.5rem]",
  brief: "h-[30svh] min-h-[11rem] max-h-[18rem]",
};

export function SceneShell({
  page,
  onHome,
  children,
}: {
  page: ScenePage;
  /** In-app navigation home; without it the wordmark is a plain link to /. */
  onHome?: () => void;
  children: ReactNode;
}) {
  const { plate, band } = sceneFor(page);
  const { theme } = useTheme();
  usePlateThemeColor(PLATE_TOP[theme]);
  const live = liveSetFor(page, {
    split: useMedia(SPLIT_QUERY),
    finePointer: useMedia(FINE_POINTER_QUERY),
    reduce: useReducedMotion(),
  });
  return (
    <SceneLayout
      scene={page}
      onHome={onHome}
      picture={<Plate theme={theme} state={plate} band={band} live={live} />}
    >
      {children}
    </SceneLayout>
  );
}

/** The Scene's two halves without him: a picture, and the page beside it or under it. The page behind
 *  a crew's link puts the crew's table where he would be (crews/CrewLinkPage.tsx). */
export function SceneLayout({
  scene,
  picture,
  onHome,
  children,
}: {
  scene: string;
  picture: ReactNode;
  onHome?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div
      data-scene={scene}
      className="grid min-h-svh grid-cols-1 grid-rows-[auto_1fr] bg-background split:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] split:grid-rows-1"
    >
      {picture}
      <div className="flex min-w-0 flex-col px-5 sm:px-8 split:pr-10 split:pl-14 xl:pl-[4.5rem]">
        <SceneHeader onHome={onHome} />
        <main className="enter flex flex-1 flex-col justify-start gap-6 pt-2 pb-8 split:justify-center split:pt-4">
          {children}
        </main>
        <footer className="flex shrink-0 pb-2">
          <Legal />
        </footer>
      </div>
    </div>
  );
}

/** The header of a page he is on: the wordmark alone, going home, and the theme. */
export function SceneHeader({ onHome }: { onHome?: (() => void) | undefined }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between">
      <a
        href="/"
        onClick={(e) => {
          if (!onHome) return;
          e.preventDefault();
          onHome();
        }}
        aria-label={Copy.shell.home}
        className="-ml-2 inline-flex min-h-11 items-center rounded-3 px-2 text-text outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <Wordmark />
      </a>
      <SceneThemeToggle />
    </header>
  );
}

/** The page's heading and the line under it. `hero` is the landing's and the invite's display
 *  size; the email link page and the room that won't open speak smaller. */
export function SceneIntro({
  title,
  body,
  hero = true,
}: {
  title: string;
  body?: ReactNode;
  hero?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h1
        className={cn(
          "m-0 font-display font-medium text-balance text-gold-12",
          hero
            ? "text-display"
            : "text-[clamp(1.875rem,2vw+1.125rem,2.5rem)] leading-[1.08] tracking-[-0.015em]",
        )}
      >
        {title}
      </h1>
      {body !== undefined && (
        <p className="m-0 max-w-[32ch] text-lead text-pretty text-text-muted [overflow-wrap:anywhere]">
          {body}
        </p>
      )}
    </div>
  );
}

/** The controls under the intro, held to a button's width. */
export function SceneControls({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full max-w-[24rem] flex-col gap-2.5">{children}</div>
  );
}

function Plate({
  theme,
  state,
  band,
  live,
}: {
  theme: Theme;
  state: PlateState;
  band: Band;
  live: LiveSet | null;
}) {
  const s = plateSources(theme, state);
  return (
    // Decorative: the page's words carry everything he says.
    <div
      aria-hidden
      data-plate={`${theme}-${state}`}
      className={cn(
        "relative overflow-hidden",
        BAND[band],
        "stack:sm:min-h-[50vw] stack:sm:max-h-none",
        "split:sticky split:top-0 split:h-svh split:max-h-none split:min-h-0",
      )}
      style={{ background: GROUND[theme] }}
    >
      <picture>
        <source media={SPLIT_QUERY} srcSet={s.tall} sizes="52vw" />
        <img
          src={s.src}
          srcSet={s.wide}
          sizes="100vw"
          alt=""
          decoding="async"
          fetchPriority="high"
          draggable={false}
          // Cropped, the picture keeps him whole and lets the gold run off the far edge.
          className="absolute inset-0 size-full object-cover object-[30%_50%] select-none split:object-[40%_50%]"
        />
      </picture>
      {live && (
        // Keyed by set, so a window crossing the split starts the other crop clean over its still.
        <LazyCrosstopher
          key={live}
          set={live}
          theme={theme}
          followPointer="hold"
          style={LIVE_LAYER}
        />
      )}
    </div>
  );
}

/** Over the still, and without the component's own grout, so the still shows until it is covered. */
const LIVE_LAYER = {
  position: "absolute",
  inset: 0,
  background: "transparent",
} as const;

function subscribeTo(query: string) {
  return (onChange: () => void): (() => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  };
}

/** A media query, live. False where there is no window (a static render). */
function useMedia(query: string): boolean {
  const subscribe = useMemo(() => subscribeTo(query), [query]);
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * While the plate runs across a phone's top, the browser's own bar continues it: a theme-color
 * ahead of index.html's, scoped to the stacked layout, removed when the page leaves the shell.
 */
function usePlateThemeColor(color: string): void {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = color;
    meta.media = STACK_QUERY;
    document.head.prepend(meta);
    return () => meta.remove();
  }, [color]);
}

/** The lockup's wordmark alone (its recipe: display serif semibold at 18, tracking -0.00625em). */
function Wordmark() {
  return (
    <span className="font-display text-[1.125rem] leading-none font-semibold tracking-[-0.00625em]">
      {Copy.common.appName}
    </span>
  );
}

/** The theme toggle at a full 44px, its icon the header's usual size. */
function SceneThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <Button
      variant="ghost"
      onClick={toggle}
      aria-label={
        theme === "dark" ? Copy.shell.theme.toLight : Copy.shell.theme.toDark
      }
      title={Copy.shell.theme.tooltip}
      className="-mr-2.5 size-11 rounded-full [&_svg:not([class*='size-'])]:size-4"
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}

/** Terms and Privacy, on every width (the old top bar dropped them on a phone). */
export function Legal() {
  return (
    <nav className="-ml-2 flex items-center text-caption text-text-subtle">
      {(
        [
          ["/terms", Copy.common.legal.terms],
          ["/privacy", Copy.common.legal.privacy],
        ] as const
      ).map(([href, label]) => (
        <a
          key={href}
          href={href}
          className="inline-flex min-h-11 items-center rounded-3 px-2 outline-none hover:text-text-muted focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
