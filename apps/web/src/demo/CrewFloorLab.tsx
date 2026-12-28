// A crew's page with a made-up crew's solved puzzles laid out, behind `?demo=crew-floor` in development
// only (App.tsx). `count` is how many it has solved, `people` how many it is, `minis=1` that most of those are
// small, `on=1` that a puzzle is being solved, `full=1` that they have the whole screen, `wait` how many
// milliseconds each page takes, `hard=1` or `hard=long` lays the puzzles whose backs are the hard ones, and `L`
// lays one more. Nothing here asks the server anything.
import { useEffect, useMemo, useState } from "react";
import type { CrewTiles } from "@crossy/protocol";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { CrewsApi } from "../crews/api";
import { CrewScreen } from "../crews/CrewScreen";
import type { CrewsDesk } from "../crews/desk";
import {
  LAB_CREW,
  YOU,
  hardCrew,
  hardTiles,
  labCrew,
  labStones,
  labTiles,
} from "./crewFloorFixture";

const PAGE = 50;

function labLaid(count: number, people: number, minis: boolean) {
  const stones = labStones(count, minis);
  return { stones, tiles: labTiles(count, people, stones) };
}

export default function CrewFloorLab({ params }: { params: URLSearchParams }) {
  const asked = (name: string, otherwise: number): number =>
    Number(params.get(name) ?? otherwise);
  const [count, setCount] = useState(asked("count", 10));
  const people = asked("people", 4);
  const on = params.get("on") === "1";
  const minis = params.get("minis") === "1";
  const wait = asked("wait", 0);
  const hard = params.get("hard");
  const [laid, setLaid] = useState(params.get("full") === "1");
  useEffect(() => {
    const more = (e: KeyboardEvent): void => {
      if (e.key === "L") setCount((n) => n + 1);
    };
    window.addEventListener("keydown", more);
    return () => window.removeEventListener("keydown", more);
  }, []);
  const desk = useMemo((): CrewsDesk => {
    const crew =
      hard === null ? labCrew(count, people, on) : hardCrew(hard === "long");
    const { tiles: all, stones } =
      hard === null ? labLaid(count, people, minis) : hardTiles();
    const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
    const games = all.map((tile) => ({
      ...tile,
      slop: null,
      canRemovePuzzle: false,
    }));
    const api: Partial<CrewsApi> = {
      page: () =>
        ok({
          crew,
          link: "https://crossy.party/crew/AAAAAAAAAAAAAAAAAAAAAA",
          games: games.slice(0, 10),
          nextBefore: games[9]?.completedAt ?? null,
        }),
      olderGames: () => ok({ games: games.slice(10), nextBefore: null }),
      tiles: (_, before): ReturnType<CrewsApi["tiles"]> => {
        const from =
          before === null ? all : all.filter((t) => t.number < before);
        const tiles = from.slice(0, PAGE);
        const answer = ok({
          tiles,
          places: all.map((tile) => tile.at),
          stones,
          nextBefore: from.length > PAGE ? tiles.at(-1)!.number : null,
        } satisfies CrewTiles);
        return new Promise((then) => setTimeout(() => then(answer), wait));
      },
    };
    return {
      api: api as CrewsApi,
      you: YOU,
      crews: { phase: "ready", data: [crew] },
      reload: () => undefined,
      newCrew: crew,
      leave: () => undefined,
      left: new Set(),
    };
  }, [count, people, on, minis, wait, hard]);
  return (
    <SidebarProvider>
      <div className="hidden w-60 shrink-0 md:block" />
      <main className="h-svh min-w-0 flex-1">
        <CrewScreen
          desk={desk}
          crewId={LAB_CREW}
          laid={laid}
          onLaid={setLaid}
          onKept={() => undefined}
          onRoom={(gameId) => console.info("open", gameId)}
          onWait={() => Promise.resolve(null)}
          onHome={() => undefined}
          onStart={() => undefined}
        />
      </main>
    </SidebarProvider>
  );
}
