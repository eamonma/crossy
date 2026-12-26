// The endgame's review lab, behind `?demo=endgame`: the production surface (endgame/Endgame.tsx)
// on synthetic rooms, inside the same framed panel and under the same toolbar a real room
// wears, with no backend. It exists so every state can be looked at and measured without a
// finished game to hand. Query parameters pick the room and the state:
//
//   room=four | five | solo | sittings | seven    which synthetic room (endgameFixtures.ts)
//        | long | big | two | twelve
//   as=member | late | nobody | loading           what the two routes answered: both, picks
//                                                 only (a later joiner), neither, not yet
//   title=<text>                                  the room's name, in place of the fixture's
//   time=<seconds>                                the toolbar's time, held there (a long clock)
//   prose=1                                       clue prose over a grid that has none
//                                                 (endgameProse.ts), for the clue list
//   names=longest                                 every person a moment names is the room's
//                                                 longest name: the worst case for a line
//   titles=1                                      the room's titles (titlesFixture.ts), and the
//                                                 reveal: scene=live (the finish seen on this
//                                                 page, the ceremony) or quiet (a TV in the
//                                                 room); by default the room is opened afterwards
//                                                 and plays none until Play again; self=<n> is
//                                                 whose page it is, by roster place;
//                                                 titles=room plays the room's own moments that
//                                                 lift a few squares (the slow cooker, the veto,
//                                                 the slow burn, the blitz) instead;
//                                                 bare=1 strips every title's squares, so each
//                                                 moment names its people in the caption band
//                                                 With titles comes what everyone was like, in
//                                                 the order of the room's first squares:
//                                                 when=today says tonight, self=none is someone
//                                                 who placed nothing, left=<n> is somebody the
//                                                 room no longer knows, alone=1 leaves the
//                                                 titles out and keeps the rest
//   screen=tv                                     the party TV on the room instead, seeing the
//                                                 last square land (tvLabStore.ts)
//   reactions=1                                   the room's recorded reactions in the replay,
//                                                 and its curtain call (reactionsFixture.ts)
//   spam=1                                        a teammate holds a reaction on the finished
//                                                 board: the finish spam, on the page or the TV
//
// Light and dark follow the app's theme, and reduced motion follows the system's setting. The
// room's own reactions land on this page only: there is no session to send them to, so a tap
// and a hold (the finish spam) draw here and go nowhere.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Endgame } from "../endgame/Endgame";
import type { SolveHandover } from "../endgame/Endgame";
import { buildPlayLog } from "../endgame/playLog";
import type { EndgameData, WirePick } from "../endgame/wire";
import { PartyTv } from "../party/tv/PartyTv";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { useReactions } from "../reactions/useReactions";
import { GameStore } from "../store/gameStore";
import { CompletedMosaicBoard } from "../ui/CompletedMosaic";
import { plainRoster, rosterOf } from "../ui/completionAttribution";
import { formatDuration } from "../ui/gameTime";
import { GameToolbar } from "../ui/GameToolbar";
import { useTheme } from "../ui/useTheme";
import { endgameFixture } from "./endgameFixtures";
import type { EndgameFixture } from "./endgameFixtures";
import { withProse } from "./endgameProse";
import { fixturePersonalities } from "./personalitiesFixture";
import { fixtureRoomTitles, fixtureTitles } from "./titlesFixture";
import { tvLabStore } from "./tvLabStore";
import { fixtureReactions, teammateSpam } from "./reactionsFixture";

export function EndgameLab({ params }: { params: URLSearchParams }) {
  const roomName = params.get("room") ?? "four";
  const prose = params.get("prose") === "1";
  const fixture = useMemo(() => {
    const f = endgameFixture(roomName);
    const bare = [...f.puzzle.acrossClues, ...f.puzzle.downClues].every(
      (c) => !c.text,
    );
    return prose && bare ? { ...f, puzzle: withProse(f.puzzle) } : f;
  }, [roomName, prose]);
  const as = params.get("as") ?? "member";
  const longest = params.get("names") === "longest";
  const titlesParam = params.get("titles");
  const withTitles = titlesParam === "1" || titlesParam === "room";
  const scene = params.get("scene") ?? "afterwards";
  const bare = params.get("bare") === "1";
  const titles = useMemo(() => {
    const all =
      titlesParam === "room"
        ? fixtureRoomTitles(fixture)
        : withTitles
          ? fixtureTitles(fixture)
          : [];
    return bare ? all.map((x) => ({ ...x, cells: [] })) : all;
  }, [titlesParam, withTitles, fixture, bare]);
  const alone = params.get("alone") === "1";
  const personalities = useMemo(
    () => (withTitles ? fixturePersonalities(fixture) : []),
    [withTitles, fixture],
  );
  const left = Number.parseInt(params.get("left") ?? "", 10);
  const members = useMemo(
    () => fixture.members.filter((_, i) => i !== left),
    [fixture, left],
  );
  const owners = useMemo(
    () =>
      new Map(
        fixture.keystrokes.events.flatMap((ev) =>
          ev.first ? [[ev.cell, ev.userId] as const] : [],
        ),
      ),
    [fixture],
  );
  const recorded = params.get("reactions") === "1";
  const spam = params.get("spam") === "1";
  // The room's own reactions, live on this page and sent nowhere (no session).
  const [labStore] = useState(
    () => new GameStore({ transport: { send() {} } }),
  );
  const reactions = useReactions(labStore, DEFAULT_RESOLVED_REACTION_SET, true);
  useEffect(() => {
    if (!spam || params.get("screen") === "tv") return;
    const mate = fixture.members[1]?.userId ?? "mate";
    const cell = fixture.keystrokes.events.at(-1)?.cell ?? 0;
    let stop = () => {};
    const id = window.setTimeout(() => {
      stop = teammateSpam(labStore, mate, cell, "🔥", 3200);
    }, 1500);
    return () => {
      window.clearTimeout(id);
      stop();
    };
  }, [spam, labStore, fixture, params]);
  const data = useMemo<EndgameData>(() => {
    const picks = longest
      ? longestNames(fixture.picks, fixture.members)
      : fixture.picks;
    const shown = alone ? [] : titles;
    if (as === "late")
      return { kind: "list", picks, titles: shown, personalities };
    if (as === "nobody") return { kind: "rest" };
    if (as === "loading") return { kind: "loading" };
    return {
      kind: "play",
      keystrokes: recorded
        ? { ...fixture.keystrokes, reactions: fixtureReactions(fixture) }
        : fixture.keystrokes,
      picks,
      titles: shown,
      personalities,
    };
  }, [as, fixture, longest, titles, personalities, alone, recorded]);
  const selfAt = Number.parseInt(
    params.get("self") ?? (as === "late" ? "none" : "0"),
    10,
  );
  const selfId = fixture.members[selfAt]?.userId ?? null;
  const handover = useMemo(
    () =>
      withTitles && (scene === "live" || scene === "quiet")
        ? labHandover(fixture)
        : undefined,
    [withTitles, scene, fixture],
  );
  const [clock, setClock] = useState<number | null>(null);
  const heldTime = Number.parseInt(params.get("time") ?? "", 10);

  if (params.get("screen") === "tv")
    return (
      <TvLab
        fixture={fixture}
        titles={alone ? [] : titles}
        personalities={personalities}
        spam={spam}
      />
    );

  return (
    <div className="h-dvh md:p-4 flex flex-col overflow-hidden bg-background">
      <div className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm">
        <GameToolbar
          title={params.get("title") ?? fixture.name}
          timer={formatDuration(
            Number.isNaN(heldTime)
              ? (clock ?? fixture.keystrokes.durationSeconds)
              : heldTime,
          )}
          done
          members={fixture.members}
          selfId={selfId ?? fixture.members[0]?.userId ?? null}
          shareUrl={null}
          onBack={() => window.location.assign("/")}
        />
        <Endgame
          data={data}
          puzzle={fixture.puzzle}
          members={members}
          letters={fixture.letters}
          reactions={reactions}
          reactionSet={DEFAULT_RESOLVED_REACTION_SET}
          clue={fixture.puzzle.acrossClues[0]}
          cursor={null}
          onClock={setClock}
          handover={handover}
          selfId={selfId}
          tvInRoom={scene === "quiet"}
          finishedAt={
            params.get("when") === "today" ? new Date().toISOString() : null
          }
          owners={as === "late" ? owners : null}
        />
      </div>
    </div>
  );
}

/** The picks with every person they name swapped for the room's longest name. */
function longestNames(
  picks: readonly WirePick[],
  members: readonly { userId: string; name: string }[],
): WirePick[] {
  const longest = [...members].sort((a, b) => b.name.length - a.name.length)[0];
  if (longest === undefined) return [...picks];
  const swap = (value: unknown): unknown =>
    typeof value === "object" &&
    value !== null &&
    "user" in value &&
    typeof (value as { user: unknown }).user === "string"
      ? { user: longest.userId }
      : value;
  return picks.map((pick) => ({
    ...pick,
    sentences: pick.sentences.map((s) => ({
      ...s,
      args: Object.fromEntries(
        Object.entries(s.args).map(([k, v]) => [k, swap(v)]),
      ),
    })),
  }));
}

/** The finish as the lab stands it in: no solve to hand over, and today's bloom drawn from the
 * room's own owners, reporting its settle beat as the room's does. */
function LabBloom({
  fixture,
  onSettled,
  plain,
}: {
  fixture: EndgameFixture;
  onSettled: (settled: boolean) => void;
  plain: boolean;
}) {
  const isDark = useTheme().theme === "dark";
  const ownerMap = useMemo(() => {
    const log = buildPlayLog(fixture.keystrokes);
    const owners: Record<number, string> = {};
    for (const cell of fixture.letters.keys()) {
      const owner = log.ownerOf(cell);
      if (owner !== null) owners[cell] = owner;
    }
    return owners;
  }, [fixture]);
  const roster = useMemo(
    () =>
      plain ? plainRoster(fixture.members) : rosterOf(fixture.members, isDark),
    [fixture, isDark, plain],
  );
  const onBeat = useCallback(
    (beat: 0 | 1 | 2) => onSettled(beat === 2),
    [onSettled],
  );
  return (
    <CompletedMosaicBoard
      puzzle={fixture.puzzle}
      letters={fixture.letters}
      ownerMap={ownerMap}
      roster={roster}
      bloom
      onBeat={onBeat}
    />
  );
}

const labHandover = (fixture: EndgameFixture): SolveHandover => ({
  grid: null,
  clues: null,
  keyboard: null,
  bloom: (onSettled, plain) => (
    <LabBloom fixture={fixture} onSettled={onSettled} plain={plain} />
  ),
});

/** The party TV on the lab's room: it opens one square short, then sees the last land. */
function TvLab({
  fixture,
  titles,
  personalities,
  spam,
}: {
  fixture: EndgameFixture;
  titles: ReturnType<typeof fixtureTitles>;
  personalities: ReturnType<typeof fixturePersonalities>;
  /** Two teammates hold a reaction on the finished board: the finish spam on the TV. */
  spam: boolean;
}) {
  const [lab] = useState(() => tvLabStore(fixture));
  useEffect(() => {
    const id = window.setTimeout(() => lab.finish(), 800);
    return () => window.clearTimeout(id);
  }, [lab]);
  useEffect(() => {
    if (!spam) return;
    const events = fixture.keystrokes.events;
    const [a, b] = fixture.members;
    const stops: (() => void)[] = [];
    const id = window.setTimeout(() => {
      stops.push(
        teammateSpam(lab.store, a!.userId, events.at(-1)!.cell, "🔥", 4000),
      );
      stops.push(
        teammateSpam(lab.store, b!.userId, events.at(-9)!.cell, "🐐", 3000),
      );
    }, 4000);
    return () => {
      window.clearTimeout(id);
      for (const stop of stops) stop();
    };
  }, [spam, lab, fixture]);
  return (
    <PartyTv
      store={lab.store}
      puzzle={fixture.puzzle}
      code={null}
      name={fixture.name}
      titles={titles}
      personalities={personalities}
    />
  );
}
