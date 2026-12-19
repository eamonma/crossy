// PROTOTYPE (tv-layouts): throwaway, deleted when the owner picks. Four layouts of the party TV's
// solve phase with clues on the screen and the join QR on demand, behind `?demo=tv-layouts` in a
// dev build only (App.tsx's fenced mount). Nothing in production imports this folder.
//
//   ?v=1..5     the layout (the picker: keys 1 to 5, or the arrows); 5 is round 2's combination
//   ?open=<n>   round 2: build the board with n clues still open (the panel's slider)
//   ?stall=1    round 2: stall now (S): the room stops and the open clues take the screen
//   ?remote=1   round 2: open clues turned on from the remote (O)
//   ?clues=0|1  clues on the TV (C); on by default
//   ?qr=0|1     the join QR (Q); off by default
//   ?sim=0      hold the room still (Space toggles); it plays by default
//   ?glow=activity  who glows: today's rule, or lit only while active (G); window=<s>, fade=<ms>
//   ?chrome=0   hide the picker and the panel, for stills
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ComponentType } from "react";
import "../../party/tv/tv.css";
import "./picker.css";
import "./proto.css";
import { Margin } from "./Margin";
import { Newspaper } from "./Newspaper";
import { RollCall } from "./RollCall";
import { protoRoom } from "./room";
import type { ProtoRoom } from "./room";
import { Combined } from "./Combined";
import { GlowContext, OpenCluesContext } from "./shared";
import type { GlowRule, LayoutProps } from "./shared";
import { Subtitle } from "./Subtitle";

const VARIANTS: readonly { name: string; View: ComponentType<LayoutProps> }[] =
  [
    { name: "Roll call", View: RollCall },
    { name: "Subtitle", View: Subtitle },
    { name: "Newspaper", View: Newspaper },
    { name: "Margin", View: Margin },
    { name: "Roll call + open clues", View: Combined },
  ];

/** One move in the room this often: a lively table, not a race. */
const STEP_MS = 1400;

function readFlag(key: string, fallback: boolean): boolean {
  const v = new URLSearchParams(window.location.search).get(key);
  return v === null ? fallback : v === "1";
}

function readNumber(key: string, fallback: number): number {
  const v = Number(new URLSearchParams(window.location.search).get(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function writeParam(key: string, value: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
}

export default function TvLayoutsLab() {
  const [current, setCurrent] = useState(() => {
    const v = Number.parseInt(
      new URLSearchParams(window.location.search).get("v") ?? "",
      10,
    );
    return v >= 1 && v <= VARIANTS.length ? v - 1 : VARIANTS.length - 1;
  });
  const [clues, setClues] = useState(() => readFlag("clues", true));
  const [qr, setQr] = useState(() => readFlag("qr", false));
  const [live, setLive] = useState(() => readFlag("sim", true));
  const [chrome] = useState(() => readFlag("chrome", true));
  const [rule, setRule] = useState<GlowRule["rule"]>(() =>
    // Round 2 keeps the activity rule on; ?glow=today shows the shipping rule.
    new URLSearchParams(window.location.search).get("glow") === "today"
      ? "today"
      : "activity",
  );
  const [windowS, setWindowS] = useState(() => readNumber("window", 60));
  const [fadeMs, setFadeMs] = useState(() => readNumber("fade", 1200));
  const glow = useMemo<GlowRule>(
    () => ({ rule, windowMs: windowS * 1000 }),
    [rule, windowS],
  );
  const [copied, setCopied] = useState(false);
  const [openTarget, setOpenTarget] = useState<number | undefined>(() => {
    const v = readNumber("open", 0);
    return v > 0 ? v : undefined;
  });
  const [stall, setStall] = useState(() => readFlag("stall", false));
  const [remote, setRemote] = useState(() => readFlag("remote", false));
  const openClues = useMemo(() => ({ forced: stall, remote }), [stall, remote]);
  const [room, setRoom] = useState<ProtoRoom>(() => protoRoom(7, openTarget));
  const rebuild = useCallback((n: number) => {
    setOpenTarget(n);
    writeParam("open", String(n));
    setRoom(protoRoom(7, n));
  }, []);
  const [mount, setMount] = useState(0);

  // The room plays: someone moves every STEP_MS; a board nearly full starts over.
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => {
      if (
        openTarget !== undefined ? room.openCount() < 2 : room.filled() > 0.92
      )
        setRoom(protoRoom(Math.floor(Math.random() * 1e6), openTarget));
      else room.step();
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [live, room, openTarget]);

  // A letter landing ends a stall: the board comes back.
  useEffect(
    () =>
      room.store.subscribeLiveFill((f) => {
        if (f.filled) {
          setStall(false);
          writeParam("stall", "0");
        }
      }),
    [room],
  );
  const toggleStall = useCallback(() => {
    writeParam("stall", stall ? "0" : "1");
    writeParam("sim", stall ? "1" : "0");
    setStall(!stall);
    // Stall now: the room goes quiet. Letters resume: someone writes one at once, and it plays on.
    setLive(stall);
    if (stall) room.resume();
  }, [stall, room]);
  const toggleRemote = useCallback(() => {
    setRemote((c) => {
      writeParam("remote", c ? "0" : "1");
      return !c;
    });
  }, []);

  const setActive = useCallback((i: number) => {
    if (i < 0 || i >= VARIANTS.length) return;
    setCurrent(i);
    writeParam("v", String(i + 1));
    setMount((m) => m + 1);
  }, []);
  const toggleClues = useCallback(() => {
    setClues((c) => {
      writeParam("clues", c ? "0" : "1");
      return !c;
    });
  }, []);
  const toggleQr = useCallback(() => {
    setQr((c) => {
      writeParam("qr", c ? "0" : "1");
      return !c;
    });
  }, []);
  const toggleRule = useCallback(() => {
    setRule((c) => {
      const next = c === "today" ? "activity" : "today";
      writeParam("glow", next);
      return next;
    });
  }, []);
  const toggleLive = useCallback(() => {
    setLive((c) => {
      writeParam("sim", c ? "0" : "1");
      return !c;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = Number.parseInt(e.key, 10);
      if (num >= 1 && num <= VARIANTS.length) setActive(num - 1);
      else if (e.key === "ArrowRight")
        setActive((current + 1) % VARIANTS.length);
      else if (e.key === "ArrowLeft")
        setActive((current - 1 + VARIANTS.length) % VARIANTS.length);
      else if (e.key === "c" || e.key === "C") toggleClues();
      else if (e.key === "q" || e.key === "Q") toggleQr();
      else if (e.key === "g" || e.key === "G") toggleRule();
      else if (e.key === "s" || e.key === "S") toggleStall();
      else if (e.key === "o" || e.key === "O") toggleRemote();
      else if (e.key === " ") {
        e.preventDefault();
        toggleLive();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [
    current,
    setActive,
    toggleClues,
    toggleQr,
    toggleLive,
    toggleRule,
    toggleStall,
    toggleRemote,
  ]);

  const { View } = VARIANTS[current]!;
  return (
    <>
      <div
        className="tv"
        data-theme="dark"
        data-phase="solving"
        data-glow-rule={rule}
        style={{ "--tvp-fade": `${fadeMs}ms` } as CSSProperties}
      >
        <GlowContext.Provider value={glow}>
          <OpenCluesContext.Provider value={openClues}>
            <View key={mount} room={room} clues={clues} qr={qr} />
          </OpenCluesContext.Provider>
        </GlowContext.Provider>
      </div>
      {chrome && (
        <>
          <Picker current={current} onPick={setActive} />
          <nav className="tvp-panel" aria-label="Prototype options">
            <label>
              <input type="checkbox" checked={clues} onChange={toggleClues} />
              Clues <kbd>C</kbd>
            </label>
            <label>
              <input type="checkbox" checked={qr} onChange={toggleQr} />
              Join QR <kbd>Q</kbd>
            </label>
            <label>
              <input type="checkbox" checked={live} onChange={toggleLive} />
              Live room <kbd>Space</kbd>
            </label>
            <span className="tvp-panel-rule" aria-hidden="true" />
            <button
              type="button"
              className="tvp-panel-copy"
              aria-pressed={stall}
              onClick={toggleStall}
            >
              {stall ? "Letters resume (S)" : "Stall now (S)"}
            </button>
            <label>
              <input type="checkbox" checked={remote} onChange={toggleRemote} />
              Open clues from the remote <kbd>O</kbd>
            </label>
            <label className="tvp-panel-slider">
              <span>Open clues</span>
              <input
                type="range"
                min={2}
                max={84}
                value={openTarget ?? room.openCount()}
                onChange={(e) => rebuild(Number(e.target.value))}
              />
              <output>{room.openCount()}</output>
            </label>
            <div className="tvp-panel-presets">
              {[60, 25, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="tvp-panel-copy"
                  onClick={() => rebuild(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <span className="tvp-panel-rule" aria-hidden="true" />
            <label>
              <input
                type="checkbox"
                checked={rule === "activity"}
                onChange={toggleRule}
              />
              Glow only while active <kbd>G</kbd>
            </label>
            <label
              className="tvp-panel-slider"
              data-off={rule === "today" || undefined}
            >
              <span>Active for</span>
              <input
                type="range"
                min={10}
                max={180}
                step={5}
                value={windowS}
                disabled={rule === "today"}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setWindowS(v);
                  writeParam("window", String(v));
                }}
              />
              <output>{windowS} s</output>
            </label>
            <label
              className="tvp-panel-slider"
              data-off={rule === "today" || undefined}
            >
              <span>Fade</span>
              <input
                type="range"
                min={0}
                max={4000}
                step={100}
                value={fadeMs}
                disabled={rule === "today"}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setFadeMs(v);
                  writeParam("fade", String(v));
                }}
              />
              <output>{fadeMs} ms</output>
            </label>
            <button
              type="button"
              className="tvp-panel-copy"
              onClick={() => {
                void navigator.clipboard
                  .writeText(
                    `glow: ${rule}${rule === "activity" ? ` · active for: ${windowS}s · fade: ${fadeMs}ms` : ""}`,
                  )
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  });
              }}
            >
              {copied ? "Copied" : "Copy values"}
            </button>
          </nav>
        </>
      )}
    </>
  );
}

/** PICKER.md's picker, in React: the same markup, classes and contract. No replay button: the
 * layouts have no entrance worth re-running. Top, since the strip holds the bottom centre. */
function Picker({
  current,
  onPick,
}: {
  current: number;
  onPick: (i: number) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [ready, setReady] = useState(false);

  const move = useCallback(() => {
    const el = items.current[current];
    const h = highlight.current;
    if (el == null || h === null) return;
    h.style.width = `${el.offsetWidth}px`;
    h.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [current]);

  useLayoutEffect(() => move(), [move]);
  useEffect(() => {
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [move]);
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
      data-position="top"
      data-ready={ready || undefined}
    >
      <span
        ref={highlight}
        className="proto-picker-highlight"
        aria-hidden="true"
      />
      {VARIANTS.map((v, i) => (
        <button
          key={v.name}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === current || undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onPick(i)}
        >
          {v.name}
        </button>
      ))}
    </nav>
  );
}
