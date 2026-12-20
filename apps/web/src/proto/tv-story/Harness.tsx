// PROTOTYPE (tv-story): throwaway. Mounted only behind `?proto=tv-story` in a dev build (App.tsx,
// fenced "PROTO tv-story"); nothing in production imports it. Deleted when the owner picks.
//
// The party TV's word view as Story, with a cast key, in three layouts behind the picker:
// 1 Page, 2 Reel, 3 Card. The room is the worst one the fixtures make (room.ts). One clock drives the
// lifted word, its rows and its tape together.
//
//   ?v=1|2|3            the layout
//   scene=word|replay   a word up, or the plain replay playing with no word
//   word=6D|46A|48D|40D which word (room.ts WORDS)
//   t=<ms>              freeze the word that long after it was sent up (stills); 99999 is at rest
//   chrome=0            no picker and no panel (H toggles them)
//   reduced=1           Reduce Motion
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/web";
import { formatDuration } from "../../ui/gameTime";
import { identityColor } from "../../ui/identityRoster";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import {
  SCREENING,
  easeOut,
  facesAt,
  standingFaces,
} from "../../party/follower/wordScreening";
import type { Face } from "../../party/follower/wordScreening";
import "../../party/tv/tv.css";
import "./proto.css";
import { Card } from "./Card";
import type { CastMember, ReplayView, StageProps, WordView } from "./model";
import { Page } from "./Page";
import { Reel } from "./Reel";
import { WORDS, protoRoom } from "./room";
import {
  clueOf,
  momentAt,
  players,
  screeningOf,
  storyCounts,
  storyTimes,
  tapeOf,
} from "./story";

const VARIANTS = [
  { name: "Page", C: Page },
  { name: "Reel", C: Reel },
  { name: "Card", C: Card },
] as const;

interface Show {
  readonly key: string;
  readonly at: number;
  readonly take: number;
  readonly again: boolean;
}

const now = (): number => performance.now();

function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function asciiUpper(ch: string): string {
  const c = ch.charCodeAt(0);
  return c >= 97 && c <= 122 ? String.fromCharCode(c - 32) : ch;
}

export default function Harness({ params }: { params: URLSearchParams }) {
  const setting = useReducedMotion();
  const reduced = params.get("reduced") === "1" || setting;
  const room = protoRoom();
  const frozen = params.get("t") === null ? null : Number(params.get("t"));
  const [chrome, setChrome] = useState(params.get("chrome") !== "0");
  const [variant, setVariant] = useState(() => {
    const v = Number(params.get("v") ?? "1") - 1;
    return v >= 0 && v < VARIANTS.length ? v : 0;
  });
  const [scene, setScene] = useState<"word" | "replay">(
    params.get("scene") === "replay" ? "replay" : "word",
  );
  const [wordKey, setWordKey] = useState(params.get("word") ?? "6D");

  const pl = useMemo(() => players(room, reduced), [room, reduced]);
  useEffect(() => {
    pl.screen.start();
    return () => pl.screen.stop();
  }, [pl]);

  // The replay: playing, or paused part way with a word up.
  useEffect(() => {
    const h = pl.screen.handle;
    if (scene === "replay") {
      h.seek(Math.floor(pl.endgame.rows.length * 0.35), false);
      h.play();
    } else {
      h.seek(Math.floor(pl.endgame.rows.length * 0.55), false);
      h.pause();
    }
  }, [pl, scene]);

  const [show, setShow] = useState<Show | null>(null);
  const [leaving, setLeaving] = useState<{ show: Show; at: number } | null>(
    null,
  );
  const send = useCallback(
    (key: string, again: boolean) =>
      setShow((s) => ({
        key,
        at: now(),
        take: (s?.take ?? 0) + 1,
        again: again && s?.key === key,
      })),
    [],
  );
  const close = useCallback(() => {
    setShow((s) => {
      if (s !== null && !reduced) setLeaving({ show: s, at: now() });
      return null;
    });
  }, [reduced]);
  // A switch of layout, word or scene sends the word up again from the top.
  useEffect(() => {
    setLeaving(null);
    if (scene === "word") send(wordKey, false);
    else setShow(null);
  }, [scene, wordKey, variant, send]);

  const word = WORDS.find((x) => x.key === (show ?? leaving?.show)?.key);
  const data = useMemo(() => {
    if (word === undefined) return null;
    const clue = clueOf(room, word.num, word.dir);
    const parts = pl.endgame.partsOf(clue);
    return {
      clue,
      parts,
      screening: screeningOf(parts),
      times: storyTimes(parts),
      counts: storyCounts(parts),
      people: new Set(parts.story.keys.map((k) => k.userId)),
    };
  }, [word, room, pl]);

  // One clock for the word, its rows and its tape.
  const [t, setT] = useState(now);
  const msOf = (s: Show): number => frozen ?? t - s.at;
  const heldNow =
    show !== null &&
    data !== null &&
    momentAt(data.parts, data.screening, msOf(show), {
      reduced,
      again: show.again,
    }).held;
  const ticking =
    frozen === null && ((show !== null && !heldNow) || leaving !== null);
  useEffect(() => {
    if (!ticking) return;
    let raf = 0;
    const tick = (): void => {
      const n = now();
      setT(n);
      setLeaving((l) =>
        l !== null && n - l.at >= SCREENING.closeMs ? null : l,
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ticking]);

  const snap = useSyncExternalStore(pl.screen.subscribe, pl.screen.snapshot);

  const members: CastMember[] = useMemo(
    () =>
      room.members.map((m) => {
        const name = firstWord(m.name);
        return {
          userId: m.userId,
          name,
          initial: asciiUpper([...name][0] ?? ""),
          color: identityColor(m.color, true),
        };
      }),
    [room],
  );
  const colorOf = useMemo(() => {
    const by = new Map(members.map((m) => [m.userId, m.color]));
    return (id: string | null): string =>
      (id === null ? undefined : by.get(id)) ?? "var(--tv-subtle)";
  }, [members]);
  const nameOf = useCallback(
    (id: string): string =>
      members.find((m) => m.userId === id)?.name ?? Copy.remote.someone,
    [members],
  );

  // The plain replay's cast: who typed in the half minute of solve clock before the board.
  const second = Math.floor(snap.clockSeconds);
  const replayLit = useMemo(() => {
    const out = new Set<string>();
    for (const e of pl.screen.board.events)
      if (e.atSeconds <= second && e.atSeconds > second - 30) out.add(e.userId);
    return out;
  }, [pl, second]);
  const mover = members[3]?.name ?? Copy.remote.someone;
  const replay: ReplayView = {
    clock: formatDuration(snap.clockSeconds),
    subtitle: scene === "replay" ? snap.subtitle : null,
    mover: Copy.remote.mover.them({
      verb: scene === "replay" ? "play" : "show",
      name: mover,
    }),
    paused: scene !== "replay",
    lit: replayLit,
  };

  let wordView: WordView | null = null;
  const live = show ?? leaving?.show ?? null;
  if (data !== null && live !== null) {
    const cells = data.screening.cells;
    const standing = (): Face[] =>
      standingFaces(pl.screen.board, cells, pl.screen.pos());
    let open: number;
    let faces: Face[];
    let ink = 1;
    let moment = null as ReturnType<typeof momentAt> | null;
    if (show === null && leaving !== null) {
      open = 1 - easeOut((t - leaving.at) / SCREENING.closeMs);
      faces = standing();
    } else {
      moment = momentAt(data.parts, data.screening, msOf(live), {
        reduced,
        again: live.again,
      });
      const f = moment.frame;
      open = f.open;
      if (f.phase === "opening" || f.phase === "lead") {
        faces = live.again
          ? facesAt(data.screening, data.screening.keys.length)
          : standing();
        ink = 1 - f.clear;
      } else faces = facesAt(data.screening, f.step);
    }
    const row = moment?.row ?? null;
    wordView = {
      parts: data.parts,
      screening: data.screening,
      clue: data.clue,
      label: Copy.solve.clueName({
        number: data.clue.number,
        direction: data.clue.direction,
      }),
      shownBy: Copy.party.screening.shownBy({ name: mover }),
      times: data.times,
      counts: data.counts,
      moment,
      tape: (width: number) => tapeOf(data.parts, data.screening, width),
      colorOf,
      nameOf,
      open,
      faces,
      ink,
      step: moment?.frame.step ?? 0,
      settled: moment?.held === true,
      people: data.people,
      now: row === null ? null : (data.parts.rows[row]?.userId ?? null),
    };
  }

  const unit = useTvUnit();
  const props: StageProps = {
    puzzle: room.puzzle,
    title: room.name,
    player: pl.screen,
    members,
    colorOf,
    word: wordView,
    replay,
    reduced,
    unit,
  };
  const V = VARIANTS[variant]?.C ?? Page;

  // Keys: 1-3 and arrows switch, R sends the word up again, H hides the chrome.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= VARIANTS.length) setVariant(num - 1);
      else if (e.key === "ArrowRight")
        setVariant((v) => (v + 1) % VARIANTS.length);
      else if (e.key === "ArrowLeft")
        setVariant((v) => (v - 1 + VARIANTS.length) % VARIANTS.length);
      else if (e.key === "r" || e.key === "R") {
        if (scene === "word") send(wordKey, false);
      } else if (e.key === "h" || e.key === "H") setChrome((c) => !c);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [scene, wordKey, send]);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("v", String(variant + 1));
    url.searchParams.set("scene", scene);
    url.searchParams.set("word", wordKey);
    window.history.replaceState(null, "", url);
  }, [variant, scene, wordKey]);

  return (
    <>
      <div
        className="tv ps"
        data-theme="dark"
        data-screening={scene === "replay" ? "playing" : "paused"}
        data-word={wordView?.moment != null || undefined}
        data-reduced={reduced || undefined}
      >
        <V key={variant} {...props} />
      </div>
      {chrome && (
        <>
          <Picker
            names={VARIANTS.map((x) => x.name)}
            current={variant}
            onPick={setVariant}
            onReplay={() => scene === "word" && send(wordKey, false)}
          />
          <div className="ps-panel">
            <label>
              <input
                type="radio"
                checked={scene === "word"}
                onChange={() => setScene("word")}
              />
              Word up
            </label>
            <label>
              <input
                type="radio"
                checked={scene === "replay"}
                onChange={() => setScene("replay")}
              />
              Plain replay
            </label>
            <select
              value={wordKey}
              onChange={(e) => {
                setScene("word");
                setWordKey(e.target.value);
              }}
            >
              {WORDS.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.key}: {x.note}
                </option>
              ))}
            </select>
            <span className="ps-panel-keys">
              <button
                type="button"
                onClick={() => {
                  setScene("word");
                  send(wordKey, true);
                }}
              >
                Show again
              </button>
              <button type="button" onClick={close}>
                Close
              </button>
            </span>
          </div>
        </>
      )}
    </>
  );
}

/** The picker, PICKER.md verbatim in React. */
function Picker({
  names,
  current,
  onPick,
  onReplay,
}: {
  names: readonly string[];
  current: number;
  onPick(i: number): void;
  onReplay(): void;
}) {
  const nav = useRef<HTMLElement>(null);
  const hl = useRef<HTMLSpanElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const move = useCallback(() => {
    const el = items.current[current];
    const h = hl.current;
    if (!el || !h) return;
    h.style.width = `${el.offsetWidth}px`;
    h.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [current]);
  useLayoutEffect(move, [move]);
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
      data-ready={ready || undefined}
      data-position="top"
    >
      <span ref={hl} className="proto-picker-highlight" aria-hidden="true" />
      {names.map((n, i) => (
        <button
          key={n}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === current || undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onPick(i)}
        >
          {n}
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

/** One TV unit in px (tv.css `--u`). */
function useTvUnit(): number {
  const read = (): number =>
    Math.min(window.innerWidth / 120, window.innerHeight / 67.5);
  const [unit, setUnit] = useState(read);
  useEffect(() => {
    const on = (): void => setUnit(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return unit;
}
