// Show on a TV (PROTOCOL.md §12b). Pairing always starts from inside the room: the TV shows a code,
// a member opens the room's door, chooses Show on a TV and types the code. The field is never
// filled from a link the page was opened with.
//
// The door carries one row for TVs and, under it, the room's live TVs, each with who put the room
// on it and Disconnect, which any member may press: a TV belongs to the room, not to whoever paired
// it. The row opens Entry, one small dialog over a light scrim, so the room stays present behind
// it: the code is six of the board's squares and the sixth sends. A refused code stands, quiet,
// with its one sentence, and the next key starts over. An accepted code holds for a beat, then the
// dialog closes itself and the room's toast says the rest. Its last row is the other way to show
// the room big, this screen as the TV (Party mode), so the door carries one TV row, not two.
//
// The TV appears in the door's list once it has collected its credential, a poll or two after the
// code is accepted; the door reads the list each time it opens.
//
// While the room is being solved and a TV is listed, two switches sit under the list: Show open
// clues and Show the join code (PROTOCOL.md §9b). They are the room's, not this phone's: any member
// may flip them, every TV follows, and every member's menu shows where the room stands.
import { useEffect, useId, useRef, useState } from "react";
import type { RefObject } from "react";
import { Copy } from "@crossy/copy/web";
import { SCREEN_CODE_LENGTH, SEATS_PER_GAME_MAX } from "@crossy/protocol";
import type { ScreenOptions, ScreenSeatView } from "@crossy/protocol";
import { Check, MonitorUp, TvMinimal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { CodeSquares } from "./CodeSquares";
import { nextSquares } from "./screenCode";
import { disconnectScreen, listScreens, pairScreen } from "./screensApi";
import type { PairRefusal, ScreensApi } from "./screensApi";
import "./remote.css";

/** The TV's own address, as a person would say it across a room (TvApp.tsx). */
export const TV_ADDRESS = "tv.crossy.party";

/** How long an accepted code is shown before the dialog closes itself, in ms. */
export const HOLD_MS = 1100;

/** How long the room's toast says the TV is on its way, in ms. */
const TOAST_MS = 4000;

const ROW =
  "flex w-full items-center gap-2 rounded-2 px-2 py-1.5 text-left text-ui text-text outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-text-muted";
const RULE = "border-t border-dashed border-border-dashed";

type Problem = PairRefusal | "malformed";

function problemText(p: Problem): string {
  switch (p) {
    case "malformed":
      return Copy.remote.tv.malformed;
    case "invalid":
      return Copy.remote.tv.invalid;
    case "limit":
      return Copy.remote.tv.limit({ max: SEATS_PER_GAME_MAX });
    case "rateLimited":
      return Copy.remote.tv.rateLimited;
    case "failed":
      return Copy.remote.tv.failed;
  }
}

// ---- The door ----------------------------------------------------------------------------

export interface ShowOnTvProps {
  readonly api: ScreensApi;
  readonly members: readonly {
    readonly userId: string;
    readonly name: string;
  }[];
  readonly selfId: string | null;
  /** Open the dialog; the door closes as it opens. */
  readonly onShow: () => void;
  /**
   * The room's TV switches (PROTOCOL.md §9b) and how to flip them, while the room is being solved;
   * null otherwise. `set` sends only the flag it is given.
   */
  readonly options?: {
    readonly value: ScreenOptions;
    readonly set: (patch: Partial<ScreenOptions>) => void;
  } | null;
}

export function ShowOnTv({
  api,
  members,
  selfId,
  onShow,
  options = null,
}: ShowOnTvProps) {
  const [screens, setScreens] = useState<readonly ScreenSeatView[]>([]);
  const alive = useRef(true);

  // The wiring arrives as a fresh object each render; the room it names is what matters.
  const apiNow = useRef(api);
  apiNow.current = api;

  // The room's door mounts per opening: one read per opening.
  useEffect(() => {
    alive.current = true;
    void listScreens(apiNow.current).then((list) => {
      if (alive.current && list !== null) setScreens(list);
    });
    return () => {
      alive.current = false;
    };
  }, [api.apiBase, api.gameId]);

  const nameOf = (userId: string): string | null =>
    members.find((m) => m.userId === userId)?.name ?? null;

  const disconnect = async (seatId: string) => {
    if (await disconnectScreen(api, seatId))
      if (alive.current)
        setScreens((list) => list.filter((s) => s.seatId !== seatId));
  };

  return (
    <div data-part="show-on-tv" className="flex flex-col gap-2">
      <div className={RULE} />
      {screens.length > 0 && (
        <ul className="-mx-1 m-0 flex list-none flex-col p-0">
          {screens.map((s) => {
            const mine = s.pairedBy === selfId;
            const name = mine
              ? Copy.remote.tv.you
              : (nameOf(s.pairedBy) ?? Copy.common.someone);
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
      {options !== null && screens.length > 0 && (
        <div className="flex flex-col">
          <OptionRow
            label={Copy.remote.tv.openClues}
            checked={options.value.openClues}
            onChange={(on) => options.set({ openClues: on })}
          />
          <OptionRow
            label={Copy.remote.tv.joinCode}
            checked={options.value.joinCode}
            onChange={(on) => options.set({ joinCode: on })}
          />
        </div>
      )}
      <div className="-mx-1 flex flex-col">
        <button type="button" className={ROW} onClick={onShow}>
          <TvMinimal aria-hidden />
          <span className="min-w-0 flex-1 truncate">{Copy.remote.tv.show}</span>
        </button>
      </div>
    </div>
  );
}

/** One of the room's TV switches: its words, and the switch they name. */
function OptionRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 px-1 py-1 text-ui text-text">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer truncate">
        {label}
      </label>
      <Switch
        id={id}
        aria-label={label}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

// ---- Entry, the dialog ---------------------------------------------------------------------

export interface ShowOnTvDialogProps {
  readonly api: ScreensApi;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Party mode on this screen; unset where the room has none, and the row is not offered. */
  readonly onUseThisScreen?: (() => void) | undefined;
  /** Your colour, worn by the square the next key lands in, as on the board. */
  readonly you?: string | undefined;
}

export function ShowOnTvDialog({
  api,
  open,
  onOpenChange,
  onUseThisScreen,
  you,
}: ShowOnTvDialogProps) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        scrim="light"
        data-part="show-on-tv-dialog"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          field.current?.focus();
        }}
      >
        <Entry
          api={api}
          field={field}
          you={you}
          onClose={() => onOpenChange(false)}
          onUseThisScreen={onUseThisScreen}
        />
      </DialogContent>
    </Dialog>
  );
}

type Phase = "entering" | "sending" | "refused" | "done";

/** The dialog's body, mounted per opening: it always opens on empty squares. */
function Entry({
  api,
  field,
  you,
  onClose,
  onUseThisScreen,
}: {
  api: ScreensApi;
  field: RefObject<HTMLInputElement | null>;
  you: string | undefined;
  onClose: () => void;
  onUseThisScreen: (() => void) | undefined;
}) {
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("entering");
  const [problem, setProblem] = useState<Problem | null>(null);
  // A refused code stands in the squares: the next key starts over.
  const [stale, setStale] = useState(false);
  const lineId = useId();
  const alive = useRef(true);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Accepted: hold the check a beat, close, and let the room say the rest.
  useEffect(() => {
    if (phase !== "done") return;
    const t = window.setTimeout(() => {
      close.current();
      toast({
        id: "tv-connected",
        tone: "success",
        message: Copy.remote.tv.connected,
        duration: TOAST_MS,
      });
    }, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  const send = (full: string): void => {
    setPhase("sending");
    setProblem(null);
    setStale(false);
    void pairScreen(api, full).then((result) => {
      if (!alive.current) return;
      if (result.ok) return setPhase("done");
      setPhase("refused");
      setProblem(result.reason);
      setStale(true);
    });
  };

  const busy = phase === "sending" || phase === "done";
  const type = (raw: string): void => {
    if (busy) return;
    const next = nextSquares(raw, code, stale);
    if (next === code && !stale) return;
    setCode(next);
    setStale(false);
    setProblem(null);
    setPhase("entering");
    if (next.length === SCREEN_CODE_LENGTH) send(next);
  };
  const submit = (): void => {
    if (busy) return;
    if (code.length === SCREEN_CODE_LENGTH) return send(code);
    setPhase("refused");
    setProblem("malformed");
  };

  const line =
    phase === "sending"
      ? Copy.remote.tv.connecting
      : phase === "done"
        ? Copy.remote.tv.connected
        : problem !== null
          ? problemText(problem)
          : "";
  const opener = Copy.remote.tv.openOnTv({ address: TV_ADDRESS });
  const at = opener.indexOf(TV_ADDRESS);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{Copy.remote.tv.show}</DialogTitle>
        <DialogDescription>
          {at < 0 ? (
            opener
          ) : (
            <>
              {opener.slice(0, at)}
              <span className="font-mono text-text">{TV_ADDRESS}</span>
              {opener.slice(at + TV_ADDRESS.length)}
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      <CodeSquares
        ref={field}
        code={code}
        state={
          phase === "sending"
            ? "busy"
            : phase === "done"
              ? "done"
              : stale
                ? "refused"
                : "entering"
        }
        invalid={problem !== null}
        describedBy={lineId}
        you={you}
        onType={type}
        onSubmit={submit}
      />
      <p
        id={lineId}
        role="status"
        data-part="tv-line"
        className="tv-entry-line"
        data-tone={
          phase === "entering" || phase === "sending" ? "quiet" : "loud"
        }
      >
        {phase === "done" && <Check aria-hidden />}
        {line}
      </p>
      {onUseThisScreen !== undefined && (
        <>
          <div className={RULE} />
          <div className="-mx-1 flex flex-col">
            <button
              type="button"
              className={ROW}
              onClick={() => {
                onClose();
                onUseThisScreen();
              }}
            >
              <MonitorUp aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {Copy.remote.tv.useThisScreen}
              </span>
            </button>
          </div>
        </>
      )}
    </>
  );
}
