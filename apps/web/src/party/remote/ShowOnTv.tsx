// Show on a TV, in the room's door (PROTOCOL.md §12b). Pairing always starts from inside the room:
// the TV shows a code, a member opens the room menu, taps Show on a TV and types the code there.
// The field is never filled from a link the page was opened with. Below the row, the room's live
// TVs, each with who put the room on it and Disconnect, which any member may press: a TV belongs
// to the room, not to whoever paired it.
//
// The TV appears in the list once it has collected its credential, a poll or two after the code
// is accepted, so the list is read again shortly after.
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Copy } from "@crossy/copy/web";
import { SEATS_PER_GAME_MAX } from "@crossy/protocol";
import type { ScreenSeatView } from "@crossy/protocol";
import { TvMinimal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorLine } from "../../ui/ErrorLine";
import { readScreenCode } from "./screenCode";
import { disconnectScreen, listScreens, pairScreen } from "./screensApi";
import type { PairRefusal, ScreensApi } from "./screensApi";

/** After a code is accepted, read the list again at these delays (ms): the TV polls every 2 s. */
const RELIST_MS = [2500, 6000] as const;

const ROW =
  "flex w-full items-center gap-2 rounded-2 px-2 py-1.5 text-left text-ui text-text outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-text-muted";

type Problem = PairRefusal | "malformed";

function problemText(p: Problem): string {
  switch (p) {
    case "malformed":
      return Copy.remote.tv.malformed;
    case "invalid":
      return Copy.remote.tv.invalid;
    case "limit":
      return Copy.remote.tv.limit({ max: SEATS_PER_GAME_MAX });
    case "windowClosed":
      return Copy.remote.tv.windowClosed;
    case "rateLimited":
      return Copy.remote.tv.rateLimited;
    case "failed":
      return Copy.remote.tv.failed;
  }
}

export interface ShowOnTvProps {
  readonly api: ScreensApi;
  readonly members: readonly {
    readonly userId: string;
    readonly name: string;
  }[];
  readonly selfId: string | null;
}

export function ShowOnTv({ api, members, selfId }: ShowOnTvProps) {
  const [screens, setScreens] = useState<readonly ScreenSeatView[]>([]);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sent, setSent] = useState(false);
  const fieldId = useId();
  const hintId = useId();
  const field = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const timers = useRef<number[]>([]);

  // The wiring arrives as a fresh object each render; the room it names is what matters.
  const apiNow = useRef(api);
  apiNow.current = api;
  const relist = () => {
    void listScreens(apiNow.current).then((list) => {
      if (alive.current && list !== null) setScreens(list);
    });
  };

  // The room's door mounts per opening: one read per room, then again after a code goes in.
  useEffect(() => {
    alive.current = true;
    const pending = timers.current;
    relist();
    return () => {
      alive.current = false;
      for (const t of pending) window.clearTimeout(t);
    };
  }, [api.apiBase, api.gameId]);

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  const nameOf = (userId: string): string | null =>
    members.find((m) => m.userId === userId)?.name ?? null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSent(false);
    const read = readScreenCode(code);
    if (read === null) return setProblem("malformed");
    setProblem(null);
    setBusy(true);
    const result = await pairScreen(api, read);
    if (!alive.current) return;
    setBusy(false);
    if (!result.ok) return setProblem(result.reason);
    setCode("");
    setSent(true);
    for (const ms of RELIST_MS)
      timers.current.push(window.setTimeout(relist, ms));
  };

  const disconnect = async (seatId: string) => {
    if (await disconnectScreen(api, seatId))
      if (alive.current)
        setScreens((list) => list.filter((s) => s.seatId !== seatId));
  };

  return (
    <div data-part="show-on-tv" className="flex flex-col gap-2">
      <div className="border-t border-dashed border-border-dashed" />
      {screens.length > 0 && (
        <ul className="-mx-1 m-0 flex list-none flex-col p-0">
          {screens.map((s) => {
            const mine = s.pairedBy === selfId;
            const name = mine
              ? Copy.remote.tv.you
              : (nameOf(s.pairedBy) ?? Copy.remote.someone);
            return (
              <li
                key={s.seatId}
                className="flex items-center gap-2 px-2 py-1 text-ui text-text"
              >
                <TvMinimal
                  aria-hidden
                  className="size-3.5 shrink-0 text-text-muted"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>{Copy.remote.tv.listName}</span>
                  <span className="truncate text-caption text-text-muted">
                    {mine
                      ? Copy.remote.tv.pairedByYou
                      : Copy.remote.tv.pairedBy({ name })}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={Copy.remote.tv.disconnectLabel({ name })}
                  onClick={() => void disconnect(s.seatId)}
                >
                  {Copy.remote.tv.disconnect}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {open ? (
        <form
          noValidate
          onSubmit={(e) => void submit(e)}
          className="flex flex-col gap-1.5"
        >
          <Label htmlFor={fieldId}>{Copy.remote.tv.codeLabel}</Label>
          <Input
            ref={field}
            id={fieldId}
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setProblem(null);
              setSent(false);
            }}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={64}
            aria-invalid={problem !== null}
            aria-describedby={hintId}
          />
          <p id={hintId} className="m-0 text-caption text-text-subtle">
            {Copy.remote.tv.codeHint}
          </p>
          {problem !== null && (
            <ErrorLine role="alert">{problemText(problem)}</ErrorLine>
          )}
          {sent && (
            <p role="status" className="m-0 text-caption text-text-muted">
              {Copy.remote.tv.connected}
            </p>
          )}
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            className="self-start"
            disabled={busy}
          >
            {busy ? Copy.remote.tv.connecting : Copy.remote.tv.connect}
          </Button>
        </form>
      ) : (
        <div className="-mx-1 flex flex-col">
          <button type="button" className={ROW} onClick={() => setOpen(true)}>
            <TvMinimal aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {Copy.remote.tv.show}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
