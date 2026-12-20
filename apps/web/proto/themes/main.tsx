// The theme swatches prototype: the real app (App, its shell, the room, Home and Settings) on a
// pretend server, with each candidate theme painted over it as CSS custom properties. Served by
// the Vite dev server at /proto-themes.html; the production build never includes it.
//
//   ?theme=<id>   a candidate or reference (candidates.ts), default studio
//   ?mode=light|dark
//   ?screen=room|rooms|settings
//   ?chrome=0     hide the pickers (for stills)
import {
  StrictMode,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
} from "react";
import { createRoot } from "react-dom/client";
import { App } from "../../src/App";
import { createMockIdentity } from "../../src/identity/mockAdapter";
import type { AppConfig } from "../../src/config/config";
import "../../src/styles.css";
import "./picker.css";
import { ALL, themeCss, type Mode } from "./candidates";
import { API, ROOM, SELF, TOKEN, installFakeBackend } from "./fakeBackend";

type Screen = "room" | "rooms" | "settings";
const SCREENS: { id: Screen; label: string; path: string }[] = [
  { id: "room", label: "Room", path: `/game/${ROOM}` },
  { id: "rooms", label: "Rooms", path: "/" },
  { id: "settings", label: "Settings", path: "/settings" },
];

const params = new URLSearchParams(window.location.search);
const STATE_KEY = "crossy-proto-themes";
const stored = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "{}") as Partial<{
      theme: string;
      mode: Mode;
    }>;
  } catch {
    return {};
  }
})();
const initialTheme = params.get("theme") ?? stored.theme ?? "studio";
const initialMode: Mode =
  (params.get("mode") as Mode | null) ?? stored.mode ?? "light";
const initialScreen = (params.get("screen") as Screen | null) ?? "room";
const chrome = params.get("chrome") !== "0";

// The device's colour scheme, under the prototype's control: the app's own theme model follows
// System, so flipping this flips the app exactly as the OS would.
let dark = initialMode === "dark";
const schemeListeners = new Set<(e: MediaQueryListEvent) => void>();
const realMatchMedia = window.matchMedia.bind(window);
window.matchMedia = (query: string): MediaQueryList => {
  if (!query.includes("prefers-color-scheme")) return realMatchMedia(query);
  const wantsDark = query.includes("dark");
  const list = {
    get matches() {
      return wantsDark ? dark : !dark;
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) =>
      schemeListeners.add(cb),
    removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) =>
      schemeListeners.delete(cb),
    addListener: (cb: (e: MediaQueryListEvent) => void) =>
      schemeListeners.add(cb),
    removeListener: (cb: (e: MediaQueryListEvent) => void) =>
      schemeListeners.delete(cb),
    dispatchEvent: () => true,
  };
  return list as unknown as MediaQueryList;
};
function setDark(next: boolean): void {
  dark = next;
  for (const cb of schemeListeners)
    cb({ matches: next } as unknown as MediaQueryListEvent);
}

localStorage.setItem("crossy-theme", "system");
localStorage.setItem("crossy-palette", "studio");
const root = document.documentElement;
root.setAttribute("data-theme", dark ? "dark" : "light");
root.setAttribute("data-palette", "studio");
root.setAttribute("data-proto-theme", initialTheme);
const style = document.createElement("style");
style.id = "proto-themes";
style.textContent = themeCss();
document.head.append(style);

installFakeBackend();
window.history.replaceState(
  {},
  "",
  SCREENS.find((s) => s.id === initialScreen)!.path,
);

const config: AppConfig = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: API,
  guestsEnabled: false,
};
const identity = createMockIdentity({
  initialSession: {
    userId: SELF,
    displayName: "Marguerite Castellanos-Whitfield",
    isAnonymous: false,
    avatarUrl: null,
    provider: "discord",
  },
  token: TOKEN,
});

function go(path: string): void {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** One pill, PICKER.md's markup and wiring: a sliding highlight under the active item. */
function Pill({
  items,
  active,
  onPick,
  position,
  tail,
}: {
  items: { id: string; label: string }[];
  active: number;
  onPick: (i: number) => void;
  position?: "top";
  tail?: React.ReactNode;
}) {
  const nav = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const move = () => {
      const el = refs.current[active];
      if (!el || !highlight.current) return;
      highlight.current.style.width = `${el.offsetWidth}px`;
      highlight.current.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [active]);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => setReady(true)),
    );
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <nav
      ref={nav}
      className="proto-picker"
      aria-label="Prototype variants"
      data-position={position}
      data-ready={ready ? "" : undefined}
    >
      <span
        ref={highlight}
        className="proto-picker-highlight"
        aria-hidden="true"
      />
      {items.map((item, i) => (
        <button
          key={item.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === active ? "" : undefined}
          aria-current={i === active ? "true" : undefined}
          onClick={() => onPick(i)}
        >
          {item.label}
        </button>
      ))}
      {tail}
    </nav>
  );
}

function Harness() {
  const [theme, setTheme] = useState(
    Math.max(
      0,
      ALL.findIndex((t) => t.id === initialTheme),
    ),
  );
  const [mode, setMode] = useState<Mode>(initialMode);
  const [screen, setScreen] = useState(
    SCREENS.findIndex((s) => s.id === initialScreen),
  );

  useEffect(() => {
    const t = ALL[theme]!;
    root.setAttribute("data-proto-theme", t.id);
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ theme: t.id, mode }));
    const url = new URL(window.location.href);
    url.searchParams.set("v", String(theme + 1));
    window.history.replaceState(window.history.state, "", url);
  }, [theme, mode]);

  useEffect(() => {
    setDark(mode === "dark");
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= ALL.length) setTheme(n - 1);
      // The room's own arrows move the cursor, so the picker takes them only off the board.
      else if (SCREENS[screen]!.id !== "room" && e.key === "ArrowRight")
        setTheme((i) => (i + 1) % ALL.length);
      else if (SCREENS[screen]!.id !== "room" && e.key === "ArrowLeft")
        setTheme((i) => (i - 1 + ALL.length) % ALL.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  if (!chrome) return null;
  return (
    <>
      <Pill
        items={SCREENS.map((s) => ({ id: s.id, label: s.label }))}
        active={screen}
        position="top"
        onPick={(i) => {
          setScreen(i);
          go(SCREENS[i]!.path);
        }}
        tail={
          <>
            <span className="proto-picker-divider" aria-hidden="true" />
            <button
              type="button"
              className="proto-picker-item"
              onClick={() => setMode((m) => (m === "light" ? "dark" : "light"))}
            >
              {mode === "light" ? "Day" : "Night"}
            </button>
          </>
        }
      />
      <Pill
        items={ALL.map((t) => ({ id: t.id, label: t.name }))}
        active={theme}
        onPick={setTheme}
      />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App config={config} identity={identity} />
    <Harness />
  </StrictMode>,
);
