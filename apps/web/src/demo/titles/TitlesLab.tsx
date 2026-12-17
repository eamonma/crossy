// Prototype only, dev builds only: `?demo=titles`. How the endgame's titles tie into the finish on
// the web and in party mode, in three directions, on the titles engine's own output for the
// realistic rooms (rooms.ts). Not wired to a server; nothing here ships.
//
//   dir=curtain|cards|bow                     the direction (Curtain call, Place cards, Take a bow)
//   room=<key>                                a realistic room (rooms.json)
//   surface=tv|desk|phone|party|rooms|share   the TV finale; the end of the log on a desktop and on
//                                             a phone; a member's phone during the TV's finale; the
//                                             Rooms screen's recently solved cards; the share card
//   reduced=1                                 Reduce Motion's still variant
//   at=<seconds>                              hold the TV's finale at a moment
//   self=<userId>                             whose phone, on the party surface
//   card=<n>                                  which of the finale's cards the TV is on (party)
//   pick=<n>                                  a credit row chosen at the end of the log
//   chrome=0                                  hide the picker, for capture
//   theme=light|dark                          the app's theme
import { useEffect, useMemo, useState } from "react";
import { useTheme } from "../../ui/useTheme";
import type { Direction } from "./credits";
import { LogEnd } from "./LogEnd";
import { PartyPhone } from "./PartyPhone";
import { RoomsShelf } from "./RoomsShelf";
import { titlesRoom, titlesRooms } from "./rooms";
import { ShareCards } from "./ShareCards";
import { TvFinale, useFinaleClock } from "./TvFinale";

const DIRECTIONS: readonly { key: Direction; label: string }[] = [
  { key: "curtain", label: "Curtain call" },
  { key: "cards", label: "Place cards" },
  { key: "bow", label: "Take a bow" },
];
const SURFACES = [
  { key: "tv", label: "TV finale" },
  { key: "desk", label: "Log end, desktop" },
  { key: "phone", label: "Log end, phone" },
  { key: "party", label: "Party phone during the finale" },
  { key: "rooms", label: "Rooms card" },
  { key: "share", label: "Share card" },
] as const;
type Surface = (typeof SURFACES)[number]["key"];

export default function TitlesLab({ params }: { params: URLSearchParams }) {
  const [dir, setDir] = useState<Direction>(
    (params.get("dir") as Direction | null) ?? "curtain",
  );
  const [roomKey, setRoomKey] = useState(params.get("room") ?? "five-quick");
  const [surface, setSurface] = useState<Surface>(
    (params.get("surface") as Surface | null) ?? "tv",
  );
  const [reduced, setReduced] = useState(params.get("reduced") === "1");
  const [epoch, setEpoch] = useState(0);
  const chrome = params.get("chrome") !== "0";
  const heldAt = Number.parseFloat(params.get("at") ?? "");
  const room = useMemo(() => titlesRoom(roomKey), [roomKey]);
  const t = useFinaleClock(Number.isNaN(heldAt) ? null : heldAt, epoch);
  const { setPreference } = useTheme();
  const theme = params.get("theme");
  useEffect(() => {
    if (theme === "light" || theme === "dark") setPreference(theme);
  }, [theme, setPreference]);

  // Keep the address in step with the picker, so a view can be linked.
  useEffect(() => {
    const next = new URLSearchParams(window.location.search);
    next.set("dir", dir);
    next.set("room", roomKey);
    next.set("surface", surface);
    if (reduced) next.set("reduced", "1");
    else next.delete("reduced");
    window.history.replaceState({}, "", `?${next.toString()}`);
  }, [dir, roomKey, surface, reduced]);

  const card = Number.parseInt(params.get("card") ?? "", 10);
  const pick = Number.parseInt(params.get("pick") ?? "", 10);

  return (
    <>
      {surface === "tv" && (
        <TvFinale
          key={`${dir}-${roomKey}-${epoch}`}
          room={room}
          direction={dir}
          reduced={reduced}
          t={t}
        />
      )}
      {(surface === "desk" || surface === "phone") && (
        <LogEnd
          key={`${dir}-${roomKey}`}
          room={room}
          direction={dir}
          chosen={Number.isNaN(pick) ? -1 : pick}
        />
      )}
      {surface === "party" && (
        <PartyPhone
          key={`${dir}-${roomKey}`}
          room={room}
          direction={dir}
          reduced={reduced}
          selfId={params.get("self") ?? room.members[0]?.userId ?? ""}
          card={Number.isNaN(card) ? null : card}
        />
      )}
      {surface === "rooms" && <RoomsShelf direction={dir} />}
      {surface === "share" && <ShareCards room={room} direction={dir} />}

      {chrome && (
        <div className="fixed left-2 top-2 z-50 flex flex-wrap items-center gap-2 rounded-2 border border-border bg-panel px-2 py-1 text-caption text-text shadow-sm">
          <select
            value={dir}
            onChange={(e) => setDir(e.target.value as Direction)}
            className="bg-panel"
          >
            {DIRECTIONS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </select>
          <select
            value={roomKey}
            onChange={(e) => setRoomKey(e.target.value)}
            className="bg-panel"
          >
            {titlesRooms().map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            value={surface}
            onChange={(e) => setSurface(e.target.value as Surface)}
            className="bg-panel"
          >
            {SURFACES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={reduced}
              onChange={(e) => setReduced(e.target.checked)}
            />
            Reduce Motion
          </label>
          {surface === "tv" && (
            <button
              type="button"
              className="rounded-2 border border-border px-2"
              onClick={() => setEpoch((n) => n + 1)}
            >
              Replay
            </button>
          )}
          {surface === "tv" && (
            <span className="font-mono text-text-muted">{t.toFixed(1)} s</span>
          )}
        </div>
      )}
    </>
  );
}
