// Prototype, throwaway: the whole finished board as kiln tiles, three directions behind the
// picker, at `?demo=endgame&proto=porcelain-board`. Nothing in production imports it; the endgame
// lab loads it lazily. One clock from the finish drives the finish, the titles and the rest.
//
//   v=1|2|3                    the direction (the picker; keys 1-3, arrows, R replays)
//   room=four|five|solo|starter  four solvers; five with the amber player; one solver on the
//                              15 by 15; the 5 by 5 alone
//   screen=phone|desktop|tv    a 390 px phone, the page's panel, or the party TV's finish
//   scene=stage|quiet          no TV in the room (this screen stages the titles), or a TV in the
//                              room (this phone stays quiet and plain until the TV is done)
//   t=<seconds>&pause=1        hold the clock (for stills)
//   chrome=0                   no picker and no panel (for stills and clips)
//   draw=canvas|svg            one canvas (the default), or SVG nodes as Glaze ships
//   speed, spread, glaze, proud, amber, moon   the panel's values
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { sayTitles, closingLine } from "../../endgame/titles/reader";
import { buildSequence, TIMING } from "../../endgame/titles/sequence";
import { peopleOf } from "../../endgame/people";
import { IDENTITY_ROSTER } from "../../ui/identityRoster";
import { useTheme } from "../../ui/useTheme";
import { endgameFixture } from "../endgameFixtures";
import type { EndgameFixture } from "../endgameFixtures";
import { fixtureTitles } from "../titlesFixture";
import {
  DIRECTIONS,
  F0,
  endAt,
  frameAt,
  momentAt,
  waveLength,
} from "./directions";
import type { Ctx } from "./directions";
import { Stage } from "./Stage";
import "../../endgame/titles/reveal.css";
import "./porcelain-board.css";

// The kiln's materials, set in porcelain-board.css: the blocks' ink glaze, the quiet mosaic's clear
// glaze over white, the umber the amber guard fires toward, and the bone body a thin glaze shows.
const INK = "var(--pb-ink)";
const WHITE_GLAZE = "var(--pb-white-glaze)";
const UMBER = "var(--pb-umber)";
const BONE = "var(--pb-bone)";
/** The amber player's two identity variants (ui/identityRoster.ts, ochre). */
const OCHRE_SLOT = IDENTITY_ROSTER.find((s) => s.name === "ochre")!;
const OCHRE = new Set([OCHRE_SLOT.light, OCHRE_SLOT.dark]);
/** The amber guard: ochre fired deeper, toward umber, so the satin never reads as the house gold. */
const guard = (c: string): string =>
  OCHRE.has(c) ? `color-mix(in oklch, ${c} 68%, ${UMBER})` : c;

/** One person on the 15 by 15: the four room's grid, every square theirs. */
function soloOf(f: EndgameFixture): EndgameFixture {
  const one = f.members[0]!;
  return {
    ...f,
    key: "solo15",
    name: "Alone on Thursday",
    members: [one],
    keystrokes: {
      ...f.keystrokes,
      events: f.keystrokes.events.map((e) => ({ ...e, userId: one.userId })),
    },
  };
}

function fixtureFor(room: string): EndgameFixture {
  if (room === "solo") return soloOf(endgameFixture("four"));
  if (room === "starter") return endgameFixture("solo");
  if (room === "five") return endgameFixture("five");
  return endgameFixture("four");
}

const num = (p: URLSearchParams, key: string, fallback: number): number => {
  const v = Number.parseFloat(p.get(key) ?? "");
  return Number.isFinite(v) ? v : fallback;
};

interface Stats {
  fps: number;
  p95: number;
  worst: number;
  frames: number;
}

export default function PorcelainBoardLab({
  params,
}: {
  params: URLSearchParams;
}) {
  const [opts, setOpts] = useState(() => ({
    v: Math.min(3, Math.max(1, Math.round(num(params, "v", 1)))),
    room: params.get("room") ?? "four",
    screen: params.get("screen") ?? "desktop",
    scene: params.get("scene") ?? "stage",
    speed: num(params, "speed", 1),
    spread: num(params, "spread", 1.05),
    proud: params.get("proud") === "1",
    glaze: num(params, "glaze", 0.6),
    amber: params.get("amber") !== "0",
    moon: num(params, "moon", 0.16),
    draw: params.get("draw") === "svg" ? "svg" : "canvas",
  }));
  const held = params.get("t");
  const [paused, setPaused] = useState(
    params.get("pause") === "1" || held !== null,
  );
  const [t, setT] = useState(() => (held === null ? 0 : num(params, "t", 0)));
  const at = params.get("at");
  const [take, setTake] = useState(0);
  const chrome = params.get("chrome") !== "0";
  const { theme, toggle } = useTheme();
  const tv = opts.screen === "tv";
  const dark = tv || theme === "dark";

  // Every option lives in the address, so a still is a link. The held time is written only while
  // paused: a running clock never touches the address (replaceState every frame is costly).
  const heldT = paused ? t.toFixed(2) : null;
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(opts))
      url.searchParams.set(
        k,
        typeof v === "boolean" ? (v ? "1" : "0") : String(v),
      );
    if (heldT !== null) url.searchParams.set("t", heldT);
    else url.searchParams.delete("t");
    url.searchParams.set("pause", heldT !== null ? "1" : "0");
    window.history.replaceState(null, "", url);
  }, [opts, heldT]);

  const fixture = useMemo(() => fixtureFor(opts.room), [opts.room]);
  const people = useMemo(
    () =>
      peopleOf(
        fixture.members.map(({ userId, name, color }) => ({
          userId,
          name,
          color,
        })),
        dark,
      ),
    [fixture, dark],
  );
  const colorOf = useCallback(
    (id: string | null) => {
      const c = people.colorOf(id);
      return opts.amber ? guard(c) : c;
    },
    [people, opts.amber],
  );
  const nameOf = useCallback(
    (id: string) => people.nameOf(id) ?? "A solver",
    [people],
  );
  const owner = useMemo(() => {
    const out = new Map<number, string>();
    for (const e of fixture.keystrokes.events)
      if (e.first) out.set(e.cell, e.userId);
    return out;
  }, [fixture]);
  const solo = new Set(owner.values()).size <= 1;
  const cast = useMemo(() => fixture.members.map((m) => m.userId), [fixture]);
  const seq = useMemo(
    () =>
      buildSequence({
        titles: sayTitles(fixtureTitles(fixture)),
        solo,
        beat: TIMING.beat,
        first: TIMING.liveFirst,
        closing: closingLine(solo),
        cast,
        nameOf,
      })!,
    [fixture, solo, cast, nameOf],
  );
  const reduced = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const ctx = useMemo<Ctx>(
    () => ({
      cols: fixture.puzzle.cols,
      rows: fixture.puzzle.rows,
      blocks: fixture.puzzle.blocks,
      owner,
      colorOf,
      seq,
      quiet: opts.scene === "quiet" && !tv,
      reduced,
      spread: opts.spread,
      ink: INK,
      white: WHITE_GLAZE,
      proud: opts.proud,
      thin: (c: string) =>
        opts.glaze >= 1
          ? c
          : `color-mix(in oklch, ${c} ${Math.round(opts.glaze * 100)}%, ${BONE})`,
    }),
    [fixture, owner, colorOf, seq, opts, tv, reduced],
  );
  const end = endAt(ctx);
  // For stills and clips: set the clock from outside, and read the named moments.
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__pbSeek = (x: number) => {
      setPaused(true);
      setT(x);
    };
    w.__pbMoment = (name: string) => momentAt(name, ctx);
    w.__pbEnd = end;
  }, [ctx, end]);
  // `at=` names a moment in place of a time: the clock is set there once, held.
  const atDone = useRef(false);
  useEffect(() => {
    if (at === null || atDone.current) return;
    atDone.current = true;
    const x = momentAt(at, ctx);
    if (x !== null) {
      setPaused(true);
      setT(x);
    }
  }, [at, ctx]);
  const dir = DIRECTIONS[opts.v - 1]!.key;

  // The clock, and what drawing it costs: every frame's gap while the finish's wave runs.
  const [stats, setStats] = useState<Stats | null>(null);
  const gaps = useRef<number[]>([]);
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (paused) return;
    let id = 0;
    let last = performance.now();
    const waveEnd = F0 + waveLength(ctx);
    gaps.current = [];
    const all: number[] = [];
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const next = Math.min(end, tRef.current + dt * opts.speed);
      if (tRef.current >= F0 && tRef.current <= waveEnd)
        gaps.current.push(dt * 1000);
      if (
        tRef.current <= waveEnd &&
        next > waveEnd &&
        gaps.current.length > 3
      ) {
        const g = [...gaps.current].sort((a, b) => a - b);
        const mean = g.reduce((s, x) => s + x, 0) / g.length;
        const s: Stats = {
          fps: Math.round(1000 / mean),
          p95: Math.round(g[Math.floor(g.length * 0.95)]! * 10) / 10,
          worst: Math.round(g[g.length - 1]! * 10) / 10,
          frames: g.length,
        };
        setStats(s);
        (window as unknown as { __pb?: unknown }).__pb = {
          ...s,
          images: document.querySelectorAll(".tr-board image").length,
          nodes: document.querySelectorAll(".tr-board *").length,
        };
      }
      all.push(dt * 1000);
      if (next >= end && all.length > 10) {
        const mean = all.slice(1).reduce((a, x) => a + x, 0) / (all.length - 1);
        const pb = window as unknown as { __pb?: Record<string, unknown> };
        pb.__pb = { ...(pb.__pb ?? {}), allFps: Math.round(1000 / mean) };
      }
      setT(next);
      if (next < end) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [paused, take, end, ctx, opts.speed]);

  const replay = useCallback(() => {
    setT(0);
    setStats(null);
    setPaused(false);
    setTake((n) => n + 1);
  }, []);
  const choose = useCallback(
    (v: number) => {
      setOpts((o) => ({ ...o, v }));
      replay();
    },
    [replay],
  );

  // The picker's keys (PICKER.md): 1-3, arrows, R.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        el !== null &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number.parseInt(e.key, 10);
      if (n >= 1 && n <= DIRECTIONS.length) choose(n);
      else if (e.key === "ArrowRight") choose((opts.v % DIRECTIONS.length) + 1);
      else if (e.key === "ArrowLeft")
        choose(((opts.v + DIRECTIONS.length - 2) % DIRECTIONS.length) + 1);
      else if (e.key === "r" || e.key === "R") replay();
      else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, replay, opts.v]);

  const frame = frameAt(dir, ctx, t);
  const stage = (
    <Stage
      key={`${take}-${opts.v}`}
      seq={seq}
      t={t}
      reduced={reduced}
      form={tv ? "tv" : "page"}
      self={ctx.quiet ? (fixture.members[0]?.userId ?? null) : null}
      puzzle={fixture.puzzle}
      letters={fixture.letters}
      nameOf={nameOf}
      colorOf={colorOf}
      frame={frame}
      moon={dark ? opts.moon : 0}
      canvas={opts.draw === "canvas"}
      dark={dark}
    />
  );

  return (
    <div className="pb-root" data-screen={opts.screen}>
      {opts.screen === "phone" ? (
        <div className="pb-phone">{stage}</div>
      ) : tv ? (
        <div className="pb-tv">{stage}</div>
      ) : (
        <div className="pb-desk">
          <div className="pb-panel">{stage}</div>
        </div>
      )}
      {chrome && (
        <Panel
          opts={opts}
          setOpts={(next) => {
            setOpts(next);
            replay();
          }}
          t={t}
          end={end}
          paused={paused}
          setPaused={setPaused}
          seek={(x) => {
            setPaused(true);
            setT(x);
          }}
          dark={theme === "dark"}
          toggleTheme={toggle}
          stats={stats}
        />
      )}
      {chrome && <Picker value={opts.v} onChoose={choose} onReplay={replay} />}
    </div>
  );
}

type Opts = {
  v: number;
  room: string;
  screen: string;
  scene: string;
  speed: number;
  spread: number;
  proud: boolean;
  glaze: number;
  amber: boolean;
  moon: number;
  draw: string;
};

/** The control panel (CONTROLS.md): harness chrome, top right, neutral. */
function Panel({
  opts,
  setOpts,
  t,
  end,
  paused,
  setPaused,
  seek,
  dark,
  toggleTheme,
  stats,
}: {
  opts: Opts;
  setOpts: (o: Opts) => void;
  t: number;
  end: number;
  paused: boolean;
  setPaused: (p: boolean) => void;
  seek: (t: number) => void;
  dark: boolean;
  toggleTheme: () => void;
  stats: Stats | null;
}) {
  const [copied, setCopied] = useState(false);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) =>
    setOpts({ ...opts, [k]: v });
  const config = `spread: ${opts.spread.toFixed(2)}s · board glaze: ${opts.glaze.toFixed(2)} · proud: ${opts.proud ? "on" : "off"} · amber guard: ${opts.amber ? "on" : "off"} · night key: ${opts.moon.toFixed(2)}`;
  return (
    <aside className="pb-controls" aria-label="Prototype controls">
      <label>
        <span>Room</span>
        <select value={opts.room} onChange={(e) => set("room", e.target.value)}>
          <option value="four">Four solvers, 15 by 15</option>
          <option value="five">Five, with the amber player</option>
          <option value="solo">One solver, 15 by 15</option>
          <option value="starter">One solver, 5 by 5</option>
        </select>
      </label>
      <label>
        <span>Screen</span>
        <select
          value={opts.screen}
          onChange={(e) => set("screen", e.target.value)}
        >
          <option value="phone">Phone, 390 px</option>
          <option value="desktop">Desktop</option>
          <option value="tv">Party TV</option>
        </select>
      </label>
      <label>
        <span>Room has a TV</span>
        <select
          value={opts.scene}
          onChange={(e) => set("scene", e.target.value)}
          disabled={opts.screen === "tv"}
        >
          <option value="stage">No: this screen stages the titles</option>
          <option value="quiet">Yes: this phone stays quiet</option>
        </select>
      </label>
      <div className="pb-row">
        <span>Theme</span>
        <button type="button" onClick={toggleTheme}>
          {dark ? "Night" : "Day"}
        </button>
      </div>
      <label>
        <span>Speed</span>
        <select
          value={String(opts.speed)}
          onChange={(e) => set("speed", Number(e.target.value))}
        >
          <option value="1">1x</option>
          <option value="0.5">0.5x</option>
          <option value="0.25">0.25x</option>
        </select>
      </label>
      <label>
        <span>Wave spread {opts.spread.toFixed(2)} s</span>
        <input
          type="range"
          min={0.4}
          max={2.4}
          step={0.05}
          value={opts.spread}
          onChange={(e) => set("spread", Number(e.target.value))}
        />
      </label>
      <label>
        <span>Board glaze, titles full {opts.glaze.toFixed(2)}</span>
        <input
          type="range"
          min={0.2}
          max={1}
          step={0.05}
          value={opts.glaze}
          onChange={(e) => set("glaze", Number(e.target.value))}
        />
      </label>
      <label>
        <span>Night key on porcelain {opts.moon.toFixed(2)}</span>
        <input
          type="range"
          min={0}
          max={0.5}
          step={0.01}
          value={opts.moon}
          onChange={(e) => set("moon", Number(e.target.value))}
        />
      </label>
      <label>
        <span>Drawn as</span>
        <select value={opts.draw} onChange={(e) => set("draw", e.target.value)}>
          <option value="canvas">One canvas</option>
          <option value="svg">SVG, as Glaze ships</option>
        </select>
      </label>
      <label className="pb-check">
        <input
          type="checkbox"
          checked={opts.proud}
          onChange={(e) => set("proud", e.target.checked)}
        />
        <span>Earned titles rest proud</span>
      </label>
      <label className="pb-check">
        <input
          type="checkbox"
          checked={opts.amber}
          onChange={(e) => set("amber", e.target.checked)}
        />
        <span>Amber guard</span>
      </label>
      <label>
        <span>
          Clock {t.toFixed(2)} / {end.toFixed(1)} s
        </span>
        <input
          type="range"
          min={0}
          max={end}
          step={0.01}
          value={t}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </label>
      <div className="pb-row">
        <button type="button" onClick={() => setPaused(!paused)}>
          {paused ? "Play" : "Pause"}
        </button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(config).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied" : "Copy values"}
        </button>
      </div>
      <p className="pb-stats" data-testid="pb-stats">
        {stats === null
          ? "Wave cost: play from the top"
          : `Wave: ${stats.fps} fps, p95 ${stats.p95} ms, worst ${stats.worst} ms`}
      </p>
    </aside>
  );
}

/** The picker, from PICKER.md: markup, classes and behaviour as specified. */
function Picker({
  value,
  onChoose,
  onReplay,
}: {
  value: number;
  onChoose: (v: number) => void;
  onReplay: () => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [hl, setHl] = useState<CSSProperties>({});
  const [ready, setReady] = useState(false);
  const measure = useCallback(() => {
    const el = items.current[value - 1];
    if (!el) return;
    setHl({
      width: el.offsetWidth,
      transform: `translateX(${el.offsetLeft}px)`,
    });
  }, [value]);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);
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
      data-ready={ready || undefined}
    >
      <span className="proto-picker-highlight" aria-hidden="true" style={hl} />
      {DIRECTIONS.map((d, i) => (
        <button
          key={d.key}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={value === i + 1 || undefined}
          aria-current={value === i + 1 ? "true" : undefined}
          onClick={() => onChoose(i + 1)}
        >
          {d.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  );
}
