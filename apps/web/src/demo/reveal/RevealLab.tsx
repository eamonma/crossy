// Prototype only, dev builds only: `?demo=reveal`. One title's reveal, staged as a tree of
// variations (nodes.tsx), in every setting the room can be in (scenes.ts), each setting one scene
// of screens on one clock (Wall.tsx). Not wired to a server; nothing here ships.
//
//   node=<id>           a node of the tree: root, 1a, 1b, 1c, and later rounds' children
//   scene=<key>         tv | remote | tv-remote | no-tv | later | solo
//   room=<key>          a realistic room (../titles/rooms.json); solo always plays the solo daily
//   reduced=1           Reduce Motion's still variant
//   at=<seconds>        hold the scene's clock at a moment
//   chrome=0            hide the picker, for capture
//   capture=1           a still clock driven by window.__reveal, for frame-by-frame capture
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { titlesRoom, titlesRooms } from "../titles/rooms";
import { sayTitle } from "../titles/say";
import { TREE } from "./nodes";
import { frameAt, sceneFor, SCENES } from "./scenes";
import type { SceneKey } from "./scenes";
import { buildSequence, cuesOf, press, sceneTime } from "./sequence";
import type { SceneClock } from "./sequence";
import { RevealSound } from "./sound";
import { Wall } from "./Wall";
import "./reveal.css";

const SOLO_ROOM = "solo-daily";

/** Wall seconds since mount or the last replay, or held. */
function useWall(
  held: number | null,
  epoch: number,
  capture: boolean,
): [number, (t: number) => void] {
  const [wall, setWall] = useState(held ?? 0);
  useEffect(() => {
    if (held !== null || capture) {
      setWall(held ?? 0);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (): void => {
      setWall((performance.now() - start) / 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [held, epoch, capture]);
  return [wall, setWall];
}

export default function RevealLab({ params }: { params: URLSearchParams }) {
  const [nodeId, setNodeId] = useState(() => {
    const n = params.get("node") ?? "1a";
    return TREE.ids.includes(n) ? n : "1a";
  });
  const [sceneKey, setSceneKey] = useState<SceneKey>(
    () =>
      (SCENES.find((s) => s.key === params.get("scene"))?.key ??
        "tv") as SceneKey,
  );
  const [roomKey, setRoomKey] = useState(params.get("room") ?? "five-quick");
  const [reduced, setReduced] = useState(params.get("reduced") === "1");
  const [epoch, setEpoch] = useState(0);
  const [clock, setClock] = useState<SceneClock>({ shift: 0 });
  const [sound, setSound] = useState<RevealSound | null>(null);
  const chrome = params.get("chrome") !== "0";
  const capture = params.get("capture") === "1";
  const heldAt = Number.parseFloat(params.get("at") ?? "");
  const [wall, setWall] = useWall(
    Number.isNaN(heldAt) ? null : heldAt,
    epoch,
    capture,
  );

  const room = titlesRoom(
    sceneKey === "solo"
      ? SOLO_ROOM
      : roomKey === SOLO_ROOM
        ? "five-quick"
        : roomKey,
  );
  const members = useMemo(() => room.members.map((m) => m.userId), [room]);
  const scene = useMemo(() => sceneFor(sceneKey, members), [sceneKey, members]);
  const seq = useMemo(
    () =>
      buildSequence({
        titles: room.titles,
        members,
        nameOf: (id) => room.members.find((m) => m.userId === id)?.name ?? id,
        say: sayTitle,
        beat: scene.beat,
      }),
    [room, members, scene],
  );
  const t = sceneTime(clock, wall);
  const frame = frameAt(scene, seq, t);

  const replay = useCallback(() => {
    setClock({ shift: 0 });
    setEpoch((n) => n + 1);
  }, []);
  // A new node, scene, room or motion setting starts the scene over.
  useEffect(replay, [nodeId, sceneKey, roomKey, reduced, replay]);

  const next = useCallback(
    () => setClock((c) => press(c, seq, wall)),
    [seq, wall],
  );

  // Gilt, when sound is on: each cue as the clock crosses it.
  const last = useRef(t);
  useEffect(() => {
    const from = last.current;
    last.current = t;
    if (sound === null || t < from || t - from > 0.5) return;
    for (const c of cuesOf(seq))
      if (c.at > from && c.at <= t) sound.play(c.cue);
  }, [t, seq, sound]);
  useEffect(() => () => sound?.close(), [sound]);

  // Frame-by-frame capture: the page holds still until told the time.
  useEffect(() => {
    if (!capture) return;
    (window as unknown as Record<string, unknown>)["__reveal"] = {
      set: (s: number) => flushSync(() => setWall(s)),
      restAt: seq.restAt,
      cards: seq.cards.map((c) => ({
        kind: c.kind,
        start: c.start,
        end: c.end,
        steps: c.steps,
      })),
    };
  }, [capture, seq, setWall]);

  // Keep the address in step with the picker, so a view can be linked.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    p.set("node", nodeId);
    p.set("scene", sceneKey);
    p.set("room", roomKey);
    if (reduced) p.set("reduced", "1");
    else p.delete("reduced");
    window.history.replaceState({}, "", `?${p.toString()}`);
  }, [nodeId, sceneKey, roomKey, reduced]);

  const roomLabel = room.label;
  const scale = useWallScale();

  return (
    <div className="rv-root">
      <div
        className="rv-scaler"
        style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <Wall
          nodeId={nodeId}
          scene={scene}
          room={room}
          seq={seq}
          frame={frame}
          reduced={reduced}
          roomLabel={roomLabel}
          onNext={next}
          annotate
        />
      </div>
      {chrome && (
        <div className="rv-chrome">
          <select value={nodeId} onChange={(e) => setNodeId(e.target.value)}>
            {TREE.ids.map((id) => {
              const n = TREE.resolve(id);
              return (
                <option key={id} value={id}>
                  {"  ".repeat(n.path.length - 1)}
                  {id === "root" ? n.name : `${id} ${n.name}`}
                </option>
              );
            })}
          </select>
          <select
            value={sceneKey}
            onChange={(e) => setSceneKey(e.target.value as SceneKey)}
          >
            {SCENES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={roomKey}
            disabled={sceneKey === "solo"}
            onChange={(e) => setRoomKey(e.target.value)}
          >
            {titlesRooms()
              .filter((r) => r.key !== SOLO_ROOM)
              .map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={reduced}
              onChange={(e) => setReduced(e.target.checked)}
            />
            Reduce Motion
          </label>
          <button type="button" onClick={replay}>
            Replay
          </button>
          <button type="button" onClick={next}>
            Next
          </button>
          <button
            type="button"
            onClick={() => {
              if (sound !== null) {
                setSound(null);
                return;
              }
              void RevealSound.open().then(setSound);
            }}
          >
            {sound === null ? "Sound off" : "Sound on"}
          </button>
          <span className="rv-chrome-t">
            {t.toFixed(1)} / {seq.restAt.toFixed(1)} s
          </span>
        </div>
      )}
    </div>
  );
}

/** The wall's scale: 1920 by 1080 fitted to the window. */
function useWallScale(): number {
  const read = (): number =>
    Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  const [s, setS] = useState(read);
  useEffect(() => {
    const on = (): void => setS(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return s;
}
