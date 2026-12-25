// Where a puzzle is asked for. It takes the whole window, as walking into another room does. The poster
// (poster/PosterAsk.tsx) is all of it, and loads with its letters and its picture when it is opened, so a
// waiting room never does.
import { lazy, Suspense, useState } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { SlopApi } from "./api";
import { useAsk } from "./useAsk";
import type { AskShows } from "./useAsk";
import { visitId } from "./visit";

export function AskPage({
  api,
  you,
  from,
  onRoom,
  onLeave,
}: {
  api: SlopApi;
  you: string;
  /** The crew whose page led here. */
  from: string | null;
  /** Into a waiting room, by its link's token. */
  onRoom: (token: string) => void;
  onLeave: () => void;
}) {
  const [visit] = useState(visitId);
  const ask = useAsk({ api, you, from, onRoom });
  return (
    <Suspense fallback={<div className="slop-wall min-h-dvh" aria-busy />}>
      <Poster ask={ask} onLeave={onLeave} visit={visit} />
    </Suspense>
  );
}

const Poster = lazy(() =>
  import("./poster/PosterAsk").catch(() => ({ default: NoPoster })),
);

/** The poster did not come, so the network is what is wrong. */
export function NoPoster({ onLeave }: Pick<AskShows, "onLeave">) {
  return (
    <main className="slop-wall flex min-h-dvh flex-col items-start gap-6 p-4">
      <Button variant="secondary" size="lg" onClick={onLeave}>
        <ChevronLeftIcon />
        {Copy.slop.ask.leave}
      </Button>
      <p role="alert">{Copy.common.errors.network}</p>
    </main>
  );
}
