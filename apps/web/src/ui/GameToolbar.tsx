// The room's bar: four doors and a phase slot, read left to right as back, the room's name, the
// clock, the group, the phase slot, and you at the far right (roomBar.ts derives the order).
//
// - The room's name opens the room: its facts (title, author, how the game stands), Invite (link,
//   code, QR, opened in place), the room's TVs and one row, Show on a TV, which opens its dialog
//   with Party mode inside (party/remote/ShowOnTv.tsx). Where the room cannot be shown on a TV,
//   Party mode is a row of its own.
// - The clock opens the game: the time, the record, Check puzzle for hosts and solvers (the vote
//   over the wire, PROTOCOL.md §5/§10), and the host's End game (POST /games/{id}/abandon), quiet
//   in the panel with its red only in its confirm. Spectators see the facts only. The connection
//   dot and the solved check ride on the clock.
// - The group, everyone else's faces in their player colour, steps back from the board to everyone
//   round it (around/), where a press on somebody has Go to and the host's Remove (DELETE
//   /games/{id}/members/{userId}). Where there is no room for that they open the same as a list.
// - The phase slot carries the one action the room's phase calls for: Invite while it fills, a
//   quiet share mid-solve, Share the solve once solved, nothing once ended.
// - You, a square in your colour where everyone else is round, open your own panel: your name,
//   the solving switches, Keyboard shortcuts and Settings. No theme toggle in the room.
//
// One 36px row; every trigger carries a 44px tap box (hit-target-y) without growing it. The name
// truncates before anything else yields. Gating is `isHost` from roomAdmin.ts plus the pure
// derivations in roomBar.ts and roomActions.ts; the server enforces every role gate regardless.
// The command menu's room rows (roomCommands.tsx) reach the same handlers.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/web";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  CopyIcon,
  CrossCircledIcon,
  DesktopIcon,
  GearIcon,
  KeyboardIcon,
  Pencil1Icon,
  ResetIcon,
  Share1Icon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import { Printer } from "lucide-react";
import { renderSVG } from "uqr";
import type { GameStatus, ScreenOptions } from "@crossy/protocol";
import type { SyncState } from "../store/gameStore";
import { CapsLabel, cx } from "./primitives";
import type { StackMember } from "./primitives";
import { CopyrightLine, MakersNote } from "./MakersNote";
import { abandonGame, isHost, kickMember, partitionRoster } from "./roomAdmin";
import { removeTitle } from "./roomLines";
import { checkedCountLabel, emptyCellsHint } from "./roomActions";
import {
  clockDoor,
  clockMark,
  groupOf,
  phaseSlot,
  playersHere,
  roomPhase,
} from "./roomBar";
import type { ClockMark, PhaseSlot } from "./roomBar";
import { identityColor } from "./identityRoster";
import { Face, SelfSquare } from "./roomFaces";
import { HoldButton } from "./checkVote/HoldButton";
import { roomCommands } from "./roomCommands";
import { ShowOnTv, ShowOnTvDialog } from "../party/remote/ShowOnTv";
import { copyWithToast } from "./copyToast";
import { useCommands } from "../commands/CommandMenuProvider";
import { BackCount } from "../crews/WaitingCount";
import type { CrewsInShare } from "../crews/InviteCrew";
import { useWaiting } from "../crews/InvitationsProvider";
import { joinSeries } from "./listJoin";
import { useOpenShortcuts } from "../shortcuts/opener";
import { PlacePictures } from "../solveLayout/PlacePictures";
import { useAsked } from "../solveLayout/layoutStore";
import { setPlainGrid, usePlainGrid } from "../art/plainGrid";
import { useNavPrefs } from "./useNavPrefs";
import { useTheme } from "./useTheme";
import type { Bearer } from "./homeData";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createRoomShareLink } from "../share/solvedShare";
import type { RoomShareLink } from "../share/solvedShare";

/** Room-admin wiring, threaded from LiveApp so GameToolbar stays reusable without it (the demo
 * and party surfaces pass nothing, and the popovers render their host rows as absent). */
export interface RoomAdmin {
  apiBase: string;
  gameId: string;
  bearer: Bearer;
  /** Called after a successful end-game or kick so the caller can refresh state; optional. */
  onChanged?: () => void;
}

/** Room-actions wiring (docs/design/room-actions-control.md §5), threaded from LiveApp only —
 * the RoomAdmin pattern — so the demo and other storeless surfaces never grow a check control
 * (R8). Everything here is already derived; the popover renders, it does not decide. */
export interface RoomActions {
  /** The live game status (R4: the popover renders only while `ongoing`; the toolbar's `done`
   * boolean would misread an abandoned room as check-able). */
  status: GameStatus;
  /** Spectators see neither row, so the whole trigger hides for them (design doc §5). */
  spectator: boolean;
  /** The store's connection state: pre-first-welcome (`connecting`) the status above is
   * only a placeholder, so the trigger waits for authoritative state. */
  sync: SyncState;
  /** Empty playable cells by SEQUENCED state only (R9); 0 enables the check row. */
  emptyCount: number;
  /** The game's accepted checks so far, for the quiet "Checked N times" line (R10). */
  checkCount: number;
  /** The confirmed check: re-derives fullness from sequenced state at the confirm tap and
   * sends only while still full (R2). Returns whether it sent; the dialog closes quietly
   * either way, because when stale the row is already disabled again with its hint. */
  onCheckPuzzle: () => boolean;
  /** Solo (the only connected host/solver): the proposal auto-passes at the server, so the solo
   * client keeps the confirm dialog (there is no room to interpose). Multiplayer drops the dialog
   * for hold-to-propose (PROTOCOL.md §10 client guidance; D32; the UX spec beat 1). */
  solo: boolean;
  /** A check vote is already open: a fresh proposal would be VOTE_PENDING, and a new proposal needs
   * a fresh deliberate hold (the UX spec beat 5), so the propose control rests while a vote stands. */
  voteOpen: boolean;
}

function CopyRow({
  label,
  value,
  ariaLabel,
}: {
  label: string;
  /** Null while the value is on its way (a solved room's share link): the field stands empty
   * and Copy waits. */
  value: string | null;
  ariaLabel: string;
}) {
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (outcome === null) return;
    const id = window.setTimeout(() => setOutcome(null), 1600);
    return () => window.clearTimeout(id);
  }, [outcome]);

  async function copy(): Promise<void> {
    if (value === null) return;
    try {
      await navigator.clipboard.writeText(value);
      setOutcome("copied");
    } catch {
      setOutcome("failed");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-caption font-medium text-text-subtle">{label}</span>
      {/* One 28px bar: the value and its copy action share a single field. */}
      <div className="field flex h-[1.75rem] items-center gap-1.5 pr-1 pl-2">
        <input
          readOnly
          value={value ?? ""}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={ariaLabel}
          className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-caption text-text-muted outline-none"
        />
        <Button
          variant="default"
          size="xs"
          disabled={value === null}
          onClick={() => void copy()}
          // 44px-tall hit box on the 20px Copy control; width stays inside the field row
          // (hit-target-y, styles.css).
          className="hit-target-y min-w-[3.75rem]"
        >
          {outcome === "copied" ? (
            <CheckIcon />
          ) : outcome === "failed" ? (
            <CrossCircledIcon />
          ) : (
            <CopyIcon />
          )}
          {outcome === "copied"
            ? Copy.room.share.copied
            : outcome === "failed"
              ? Copy.share.copyFailed
              : Copy.room.share.copy}
        </Button>
      </div>
    </div>
  );
}

/** The share QR's markup for `url`. Same generator and register as the party projector
 * (PartyView: uqr, ecc M, dark modules on white regardless of theme, the way a scannable code
 * must be), so the code a phone reads here is module-for-module the projector's. */
export function shareQrMarkup(url: string): string {
  return renderSVG(url, {
    ecc: "M",
    border: 2,
    whiteColor: "#ffffff",
    blackColor: "#21201c",
  });
}

/** The share QR, the share surface's in-person channel (secondary in the hierarchy the iOS
 * share card decides too, docs/design/share-surface.md): opening the popover IS the act: you
 * show your screen, no further click. It holds the panel's one link (solvedShare.ts); while a
 * solved room's share link is on its way the white tile stands blank at its full size. */
function ShareQR({ url, solved }: { url: string | null; solved: boolean }) {
  const qrMarkup = useMemo(
    () => (url === null ? "" : shareQrMarkup(url)),
    [url],
  );
  return (
    <div className="flex items-center gap-3">
      <div
        role="img"
        aria-label={solved ? Copy.room.share.solved.qr : Copy.room.share.qr}
        className="aspect-square w-[7.5rem] shrink-0 rounded-md bg-white p-1.5 leading-none shadow-sm [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
        dangerouslySetInnerHTML={{ __html: qrMarkup }}
      />
      <p className="m-0 min-w-0 text-caption text-text-subtle">
        {solved ? Copy.room.share.solved.qrHint : Copy.room.share.qrHint}
      </p>
    </div>
  );
}

/** Whether the browser offers its own share sheet. */
function canSystemShare(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.share === "function"
  );
}

/** Open the browser's share sheet with `url`. */
function openSystemShare(url: string): void {
  // A dismissed sheet rejects with AbortError; dismissal is not an error.
  void navigator.share({ url }).catch(() => {});
}

/** Open the browser's share sheet with `target`'s link. */
function sendSystemShare(target: RoomShareLink): void {
  void target.url().then(openSystemShare);
}

/** The system share, the catch-all channel (tertiary): navigator.share where the platform
 * offers it, feature-detected, and simply absent where it does not; the copy row above is
 * the graceful fallback, never a broken button. It sends the panel's one link: the room's
 * invite link, or a solved room's share link (solvedShare.ts). */
function NativeShareRow({ target }: { target: RoomShareLink }) {
  if (!canSystemShare()) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="w-full justify-center"
      onClick={() => sendSystemShare(target)}
    >
      <Share1Icon />
      {Copy.room.share.send}
    </Button>
  );
}

/** End game's two-beat confirm (Settings.tsx's DeleteBlock pattern; iOS's RoomFactsPanel
 * confirmationDialog is the same shape): its open, busy and error state, shared by the popover's
 * row and the command menu's path to the same confirm. */
function useEndGame(admin: RoomAdmin | null) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(): Promise<void> {
    if (admin === null) return;
    setBusy(true);
    setError(null);
    try {
      await abandonGame(admin.apiBase, admin.bearer, admin.gameId);
      setOpen(false);
      admin.onChanged?.();
    } catch {
      setError(Copy.room.endGame.failed);
    } finally {
      setBusy(false);
    }
  }

  return {
    open,
    busy,
    error,
    start: () => {
      setError(null);
      setOpen(true);
    },
    onOpenChange: (next: boolean) => {
      if (!busy) setOpen(next);
    },
    confirm,
  };
}

type EndGame = ReturnType<typeof useEndGame>;

/** The End game confirmation. `showError` puts a failure inside it, for the command menu's
 * path, which has no popover row to carry the message. */
function EndGameDialog({
  endGame,
  showError = false,
}: {
  endGame: EndGame;
  showError?: boolean;
}) {
  return (
    <Dialog open={endGame.open} onOpenChange={endGame.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{Copy.room.endGame.title}</DialogTitle>
          <DialogDescription>{Copy.room.endGame.body}</DialogDescription>
        </DialogHeader>
        {showError && endGame.error !== null && (
          <p className="m-0 text-caption text-danger-text" role="alert">
            {endGame.error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="secondary"
            size="sm"
            disabled={endGame.busy}
            onClick={() => endGame.onOpenChange(false)}
          >
            {Copy.room.endGame.cancel}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={endGame.busy}
            onClick={() => void endGame.confirm()}
          >
            {endGame.busy
              ? Copy.room.endGame.working
              : Copy.room.endGame.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The solo check's confirmation: the end-game Dialog register exactly, non-destructive styling
 * (PROTOCOL.md §10: the command is the confirmed intent, so this dialog is the whole soft gate;
 * D27). Confirm re-derives fullness from sequenced state (R2) and the dialog closes quietly
 * either way: when stale, the disabled row and its remaining-cells hint are the explanation,
 * never a toast. */
function CheckConfirmDialog({
  open,
  onOpenChange,
  onCheckPuzzle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCheckPuzzle: () => boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{Copy.check.confirm.title}</DialogTitle>
          <DialogDescription>{Copy.check.confirm.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            {Copy.check.confirm.cancel}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              onCheckPuzzle();
              onOpenChange(false);
            }}
          >
            {Copy.check.confirm.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** No link to read (the page does not know the room's invite link). */
const NO_LINK: RoomShareLink = {
  solved: false,
  warm: () => {},
  url: () => Promise.resolve(""),
  current: () => null,
  subscribe: () => () => {},
};

/**
 * The Share popover body, exported for the node render tests. Invite concerns plus Party
 * mode only: End game moved to the room-actions popover (design doc R3, §2 — Share is the
 * room's reach, and putting the room on a TV is exactly that). The party row deliberately
 * takes no game status: it rides every status, so the completed-mosaic projector stays
 * reachable from a finished room.
 *
 * Copy, the QR and Share… all read one link (solvedShare.ts). In a solved room that is the
 * solve's share link and the words describe the finished puzzle; the invite code, which can
 * only invite, is not offered.
 */
export function SharePanel({
  shareUrl,
  inviteCode,
  onEnterParty,
  link,
  crews = null,
}: {
  shareUrl: string | null;
  inviteCode: string | null;
  onEnterParty?: (() => void) | undefined;
  /** The panel's one link. Absent, the invite link; a solved room passes its share link here. */
  link?: RoomShareLink | undefined;
  /** The reader's crews, over the link: the people they would rather not solve without. */
  crews?: CrewsInShare | null | undefined;
}) {
  const target = useMemo(
    () =>
      link ??
      (shareUrl === null ? null : createRoomShareLink(shareUrl, undefined)),
    [link, shareUrl],
  );
  const source = target ?? NO_LINK;
  const current = useSyncExternalStore(
    source.subscribe,
    source.current,
    source.current,
  );
  // The popover mounts its body on open: warm a solved room's mint then too, so Copy and Share…
  // find the link in hand and keep the click's user activation.
  useEffect(() => target?.warm(), [target]);
  const solved = target?.solved ?? false;
  const opened = useRef(crews?.opened);
  opened.current = crews?.opened;
  const hasCrews = crews !== null;
  useEffect(() => (hasCrews ? opened.current?.() : undefined), [hasCrews]);
  const description = (
    <PopoverDescription className="text-1">
      {solved
        ? Copy.room.share.solved.description
        : Copy.room.share.description}
    </PopoverDescription>
  );
  const rows = crews?.rows ?? null;
  return (
    <>
      <PopoverHeader>
        <PopoverTitle>
          {solved ? Copy.room.share.solved.title : Copy.room.share.title}
        </PopoverTitle>
        {rows === null && description}
      </PopoverHeader>
      {/* What the link does is said over the link. */}
      {rows !== null && (
        <>
          {rows}
          <div className={RULE} />
          {description}
        </>
      )}
      {/* The hierarchy, decided with the iOS share card
          (docs/design/share-surface.md): copy-link primary (the group-chat
          paste, one click, inline feedback), the QR secondary (the
          in-person scan; the popover being open is the act), the system
          share tertiary (everything else, where the platform offers it).
          The bare code rides beside the link as the spoken channel. */}
      {shareUrl === null ? (
        <p className="m-0 text-caption text-text-subtle">
          {Copy.room.share.noLink}
        </p>
      ) : (
        <CopyRow
          label={solved ? Copy.room.share.solved.link : Copy.room.share.link}
          value={current}
          ariaLabel={
            solved ? Copy.room.share.solved.link : Copy.room.share.link
          }
        />
      )}
      {inviteCode !== null && !solved && (
        <CopyRow
          label={Copy.room.share.code}
          value={inviteCode}
          ariaLabel={Copy.room.share.code}
        />
      )}
      {target !== null && (
        <>
          <ShareQR url={current} solved={solved} />
          <NativeShareRow target={target} />
        </>
      )}
      {onEnterParty !== undefined && (
        <>
          <div className="border-t border-dashed border-border-dashed" />
          {/* The projector on a TV across the room: the room's reach in person, so it
              lives with the QR it complements rather than in an account menu (R3). */}
          <Button
            variant="secondary"
            size="sm"
            className="w-full justify-center"
            onClick={onEnterParty}
          >
            <DesktopIcon />
            {Copy.party.name}
          </Button>
        </>
      )}
    </>
  );
}

const RULE = "border-t border-dashed border-border-dashed";
const MENU_ROW =
  "flex w-full items-center gap-2 rounded-2 px-2 py-1.5 text-left text-ui text-text outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-text-muted";

/** A row in a door's menu: one thing the room does today, by name. */
function MenuRow({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className={MENU_ROW} onClick={onClick}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

type Company = "solo" | "together";

/** The reader's own switch for the room: on, no phone of theirs is told that somebody asked them about a
 * clue in it (design/solve/ASKING.md A21). */
export interface RoomMute {
  readonly on: boolean;
  readonly toggle: () => void;
}

/** The clock's state mark: a lit dot while live, a grey one while it connects, a check once
 * solved, nothing once ended. The lit dot is the success green: at six pixels gold read as grey. */
function ClockGlyph({ mark }: { mark: ClockMark }) {
  // One box for every mark, so the time beside it never moves when the dot becomes a check.
  return (
    <span
      aria-hidden
      data-part="clock-mark"
      className="flex size-3.5 shrink-0 items-center justify-center"
    >
      {mark === "solved" && (
        <CheckIcon className="size-3.5 text-success-text" />
      )}
      {(mark === "live" || mark === "waiting") && (
        <span
          data-mark={mark}
          className={cx(
            "size-1.5 rounded-full",
            mark === "live" ? "bg-success-text" : "bg-text-subtle",
          )}
        />
      )}
    </span>
  );
}

/** How the game stands, under the facts: solved, ended, or checked N times. */
function RecordLine({
  status,
  checkCount,
  timer,
  company,
}: {
  status: GameStatus;
  checkCount: number;
  timer: string;
  company: Company;
}) {
  if (status === "completed") {
    return (
      <p className="m-0 flex items-center gap-1 text-caption font-medium text-success-text">
        <CheckIcon aria-hidden className="size-3.5" />
        {Copy.room.clock.solved({ company, time: timer })}
      </p>
    );
  }
  if (status === "abandoned") {
    return (
      <p className="m-0 text-caption font-medium text-text-muted">
        {Copy.room.ended}
      </p>
    );
  }
  const count = checkedCountLabel(checkCount);
  return count === null ? null : (
    <p className="m-0 text-caption text-text-subtle">{count}</p>
  );
}

/**
 * The room's door, under its name: the facts (title, author, how the game stands), then the
 * room's reach as it ships: Invite (link, code, QR, opened in place) and Party mode. Exported for
 * the node render tests.
 */
export function RoomPanel({
  title,
  author,
  note,
  copyright,
  status,
  checkCount,
  timer,
  company = "together",
  shareUrl,
  inviteCode,
  link,
  onEnterParty,
  onReplayEnding,
  onPrint,
  mute = null,
  crews,
}: {
  title: string;
  author: string | null;
  note?: string | undefined;
  copyright?: string | undefined;
  status: GameStatus;
  checkCount: number;
  timer: string | null;
  company?: Company;
  shareUrl: string | null;
  inviteCode: string | null;
  link: RoomShareLink | undefined;
  onEnterParty?: (() => void) | undefined;
  /** Plays what the puzzle ends with once more. Absent where there is nothing of it to replay. */
  onReplayEnding?: (() => void) | undefined;
  /** Opens the print options. Absent where the reader is offered no Print. */
  onPrint?: (() => void) | undefined;
  mute?: RoomMute | null;
  crews?: CrewsInShare | null | undefined;
}) {
  const [view, setView] = useState<"menu" | "invite">("menu");
  if (view === "invite") {
    return (
      <>
        <SharePanel
          shareUrl={shareUrl}
          inviteCode={inviteCode}
          link={link}
          crews={crews}
        />
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setView("menu")}
        >
          <ChevronLeftIcon />
          {Copy.room.back}
        </Button>
      </>
    );
  }
  // An ended room invites no one; a solved room's row shares the finished solve.
  const invite = status !== "abandoned" && shareUrl !== null;
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="m-0 font-display text-lead font-medium text-balance text-text">
          {title}
        </p>
        {author !== null && (
          <p className="m-0 text-caption text-text-muted">
            {Copy.room.facts.byline({ author })}
          </p>
        )}
        <CopyrightLine line={copyright} />
        {timer !== null && (
          <RecordLine
            status={status}
            checkCount={checkCount}
            timer={timer}
            company={company}
          />
        )}
        {/* The clues can be put out of sight, and the note is still here. */}
        <MakersNote note={note} />
      </div>
      {(invite ||
        onEnterParty !== undefined ||
        onReplayEnding !== undefined ||
        onPrint !== undefined ||
        mute !== null) && (
        <>
          <div className={RULE} />
          <div className="-mx-1 flex flex-col">
            {invite && (
              <MenuRow
                label={
                  status === "completed"
                    ? Copy.room.phase.shareSolve
                    : Copy.room.menu.invite
                }
                icon={<Share1Icon aria-hidden />}
                onClick={() => {
                  link?.warm();
                  setView("invite");
                }}
              />
            )}
            {onEnterParty !== undefined && (
              <MenuRow
                label={Copy.party.name}
                icon={<DesktopIcon aria-hidden />}
                onClick={onEnterParty}
              />
            )}
            {onReplayEnding !== undefined && (
              <MenuRow
                label={Copy.solve.ending.replay}
                icon={<ResetIcon aria-hidden />}
                onClick={onReplayEnding}
              />
            )}
            {onPrint !== undefined && (
              <MenuRow
                label={Copy.print.show}
                icon={<Printer aria-hidden />}
                onClick={onPrint}
              />
            )}
            {mute !== null && (
              <MenuRow
                label={
                  mute.on ? Copy.asking.mute.unmute : Copy.asking.mute.mute
                }
                icon={
                  mute.on ? (
                    <SpeakerLoudIcon aria-hidden />
                  ) : (
                    <SpeakerOffIcon aria-hidden />
                  )
                }
                onClick={mute.toggle}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}

/**
 * The game's door, under the clock: the time large, how the game stands, then (hosts and solvers,
 * while the game is on) Check puzzle, and the host's End game last, quiet, its red only in its
 * confirm. Spectators and finished rooms see the facts only. Exported for the node render tests.
 */
export function ClockPanel({
  timer,
  actions,
  status: fallbackStatus = "ongoing",
  company = "together",
  admin,
  hostHere,
}: {
  timer: string;
  actions: RoomActions | null;
  /** The status where no room-actions wiring exists (a demo surface). */
  status?: GameStatus;
  company?: Company;
  admin: RoomAdmin | null;
  hostHere: boolean;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const status = actions?.status ?? fallbackStatus;
  const sync = actions?.sync ?? "live";
  const door = clockDoor({
    status,
    spectator: actions?.spectator ?? false,
    sync,
    hostHere,
    canEnd: admin !== null,
  });
  const full = actions?.emptyCount === 0;
  return (
    <>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <ClockGlyph mark={clockMark(status, sync)} />
          <span className="font-mono text-title text-text tabular-nums">
            {timer}
          </span>
        </div>
        <RecordLine
          status={status}
          checkCount={actions?.checkCount ?? 0}
          timer={timer}
          company={company}
        />
      </div>
      {door.check && actions !== null && (
        <>
          <div className={RULE} />
          <div className="flex flex-col gap-1.5">
            {/* A vote is already open: the propose control rests (a fresh proposal needs a fresh
                hold, the UX spec beat 5), and the surface above the grid carries the ceremony. */}
            {actions.voteOpen ? (
              <p className="m-0 text-center text-caption text-text-subtle">
                {Copy.check.voteOpen}
              </p>
            ) : actions.solo ? (
              // Solo: keep the confirm dialog, the ceremony there is no room to interpose.
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                disabled={!full}
                onClick={() => setConfirmOpen(true)}
              >
                {Copy.check.action}
              </Button>
            ) : (
              // Multiplayer: hold-to-propose opens the room vote; no confirm dialog (D32; beat 1).
              <HoldButton
                label={Copy.check.action}
                disabled={!full}
                className="w-full"
                onComplete={() => actions.onCheckPuzzle()}
              />
            )}
            {/* Below a full grid the row teaches the gate instead of erroring into it (§5). */}
            {!full && !actions.voteOpen && (
              <p className="m-0 text-center text-caption text-text-subtle">
                {emptyCellsHint(actions.emptyCount)}
              </p>
            )}
          </div>
          <CheckConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            onCheckPuzzle={actions.onCheckPuzzle}
          />
        </>
      )}
      {door.endGame && admin !== null && (
        <>
          <div className={RULE} />
          <EndGameRow admin={admin} />
        </>
      )}
    </>
  );
}

/** End game in the clock's door: a quiet row at its foot, the red only in its confirm. */
function EndGameRow({ admin }: { admin: RoomAdmin }) {
  const endGame = useEndGame(admin);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={endGame.start}
      >
        {Copy.room.endGame.action}
      </Button>
      {endGame.error !== null && (
        <p className="m-0 text-caption text-danger-text" role="alert">
          {endGame.error}
        </p>
      )}
      <EndGameDialog endGame={endGame} />
    </>
  );
}

/** A person's standing under their name: the host, or watching. Away people sit under Away. */
function standing(m: StackMember): string | null {
  if (!m.connected) return null;
  if (m.role === "host") return Copy.room.roster.status.host;
  if (m.role === "spectator") return Copy.room.roster.status.watching;
  return null;
}

/**
 * The people's door, under the group: everyone in the room, here then away, you first and drawn
 * as your square. Go to for anyone whose cursor stands on the grid; Remove, behind its confirm,
 * for the host only, never on your own row. Every member can open it. Exported for the node
 * render tests.
 */
export function PeoplePanel({
  members,
  selfId,
  isDark,
  hostHere,
  goToTargets,
  onGoTo,
  onRemove,
}: {
  members: readonly StackMember[];
  selfId: string | null;
  isDark: boolean;
  hostHere: boolean;
  /** Who has a live cursor to jump to. */
  goToTargets: ReadonlySet<string>;
  onGoTo: (userId: string) => void;
  onRemove: (m: StackMember) => void;
}) {
  const { online, away } = partitionRoster(members, selfId);
  const here = [
    ...online.filter((m) => m.userId === selfId),
    ...online.filter((m) => m.userId !== selfId),
  ];
  const row = (m: StackMember) => {
    const self = m.userId === selfId;
    const status = standing(m);
    return (
      <div
        key={m.userId}
        className="flex items-center gap-2 rounded-2 px-1.5 py-1"
      >
        {self ? (
          <SelfSquare member={m} isDark={isDark} />
        ) : (
          <Face member={m} isDark={isDark} />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-ui text-text">
            {self ? Copy.room.you : m.name}
          </span>
          {status !== null && (
            <span className="text-caption text-text-subtle">{status}</span>
          )}
        </span>
        {!self && goToTargets.has(m.userId) && (
          <Button variant="ghost" size="xs" onClick={() => onGoTo(m.userId)}>
            {Copy.room.roster.goTo}
          </Button>
        )}
        {!self && hostHere && (
          <Button variant="ghost" size="xs" onClick={() => onRemove(m)}>
            {Copy.room.roster.remove.action}
          </Button>
        )}
      </div>
    );
  };
  return (
    <>
      <PopoverHeader className="px-1.5 pt-1">
        <PopoverTitle className="text-caption">
          {Copy.room.roster.title}
        </PopoverTitle>
      </PopoverHeader>
      <div className="flex flex-col gap-1">
        <CapsLabel className="px-1.5 pt-0.5">
          {Copy.room.roster.section.here}
        </CapsLabel>
        {here.map(row)}
      </div>
      {away.length > 0 && (
        <div className="flex flex-col gap-1">
          <CapsLabel className="px-1.5 pt-0.5">
            {Copy.room.roster.section.away}
          </CapsLabel>
          {away.map(row)}
        </div>
      )}
    </>
  );
}

/** One switch of your panel, its name before it. */
function PanelSwitch({
  name,
  on,
  onChange,
}: {
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 py-1">
      <span id={id} className="min-w-0 flex-1 text-ui text-text">
        {name}
      </span>
      <Switch aria-labelledby={id} checked={on} onCheckedChange={onChange} />
    </div>
  );
}

/**
 * Your door, at the bar's far right: your name and colour, the solving settings that matter
 * mid-solve (the real switches, per browser), the keyboard shortcuts and Settings. No theme in
 * the room. Exported for the node render tests.
 */
export function MePanel({
  self,
  isDark,
  spectator,
  pictured = false,
  onColour,
  onShortcuts,
  onSettings,
}: {
  self: StackMember;
  isDark: boolean;
  /** A spectator does not type, so the solving switches stay out. */
  spectator: boolean;
  /** The board has a maker's picture on it, which Plain grid takes off this screen (art/). */
  pictured?: boolean;
  /** Steps back from the board to the free colours round it (around/). */
  onColour?: (() => void) | undefined;
  onShortcuts?: (() => void) | undefined;
  onSettings?: (() => void) | undefined;
}) {
  const { prefs, setSkipFilledInWord, setBackspaceIntoPreviousWord } =
    useNavPrefs();
  const plain = usePlainGrid();
  const S = Copy.settings.solving;
  // A room being solved where the clues have somewhere to go: not a phone, not a finished room.
  const arranging = useAsked() !== null;
  return (
    <>
      <div className="flex items-center gap-2 px-1">
        <SelfSquare member={self} isDark={isDark} size="lg" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-ui font-medium text-text">
            {self.name}
          </span>
          <span className="text-caption text-text-subtle">{Copy.room.you}</span>
        </span>
        {onColour !== undefined && (
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={onColour}
          >
            {Copy.room.around.changeColour}
          </Button>
        )}
      </div>
      {(!spectator || pictured) && (
        <>
          <div className={RULE} />
          <div className="flex flex-col gap-1 px-1">
            {!spectator && (
              <>
                <CapsLabel>{S.title}</CapsLabel>
                <PanelSwitch
                  name={S.skipFilled.title}
                  on={prefs.skipFilledInWord}
                  onChange={setSkipFilledInWord}
                />
                <PanelSwitch
                  name={S.backspace.title}
                  on={prefs.backspaceIntoPreviousWord}
                  onChange={setBackspaceIntoPreviousWord}
                />
              </>
            )}
            {pictured && (
              <PanelSwitch
                name={Copy.solve.plainGrid}
                on={plain}
                onChange={setPlainGrid}
              />
            )}
          </div>
        </>
      )}
      {arranging && (
        <>
          <div className={RULE} />
          <PlacePictures />
        </>
      )}
      {(onShortcuts !== undefined || onSettings !== undefined) && (
        <>
          <div className={RULE} />
          <div className="-mx-1 flex flex-col">
            {onShortcuts !== undefined && (
              <MenuRow
                label={Copy.keyboard.title}
                icon={<KeyboardIcon aria-hidden />}
                onClick={onShortcuts}
              />
            )}
            {onSettings !== undefined && (
              <MenuRow
                label={Copy.settings.title}
                icon={<GearIcon aria-hidden />}
                onClick={onSettings}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Everyone else's faces, overlapped: four and a +N from `sm`, two and a +N on a phone. */
function GroupStack({
  others,
  isDark,
}: {
  others: readonly StackMember[];
  isDark: boolean;
}) {
  return (
    <span className="flex items-center">
      <span className="flex">
        {others.slice(0, 4).map((m, i) => (
          <Face
            key={m.userId}
            member={m}
            isDark={isDark}
            ring
            className={cx(i > 0 && "-ml-1.5", i >= 2 && "max-sm:hidden")}
          />
        ))}
      </span>
      {others.length > 4 && (
        <span className="ml-1.5 text-caption font-medium text-text-muted tabular-nums max-sm:hidden">
          {Copy.room.overflow({ count: others.length - 4 })}
        </span>
      )}
      {others.length > 2 && (
        <span className="ml-1.5 text-caption font-medium text-text-muted tabular-nums sm:hidden">
          {Copy.room.overflow({ count: others.length - 2 })}
        </span>
      )}
    </span>
  );
}

/** The host's Remove, behind its confirmation: DELETE /games/{id}/members/{userId}. Its state
 * lives with the bar, because the people's door closes when Remove is pressed. */
export function useRemove(admin: RoomAdmin | null) {
  const [target, setTarget] = useState<StackMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The dialog's title keeps the last person through its close animation.
  const last = useRef<StackMember | null>(null);
  if (target !== null) last.current = target;

  async function confirm(): Promise<void> {
    if (target === null || admin === null) return;
    setBusy(true);
    setError(null);
    try {
      await kickMember(
        admin.apiBase,
        admin.bearer,
        admin.gameId,
        target.userId,
      );
      setTarget(null);
      admin.onChanged?.();
    } catch {
      setError(Copy.room.roster.remove.failed);
    } finally {
      setBusy(false);
    }
  }

  return {
    target,
    shown: target ?? last.current,
    busy,
    error,
    start: (m: StackMember) => {
      setError(null);
      setTarget(m);
    },
    onOpenChange: (next: boolean) => {
      if (!busy && !next) setTarget(null);
    },
    confirm,
  };
}

export function RemoveDialog({
  remove,
}: {
  remove: ReturnType<typeof useRemove>;
}) {
  return (
    <Dialog open={remove.target !== null} onOpenChange={remove.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{removeTitle(remove.shown?.name)}</DialogTitle>
          <DialogDescription>{Copy.room.roster.remove.body}</DialogDescription>
        </DialogHeader>
        {remove.error !== null && (
          <p className="m-0 text-caption text-danger-text" role="alert">
            {remove.error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="secondary"
            size="sm"
            disabled={remove.busy}
            onClick={() => remove.onOpenChange(false)}
          >
            {Copy.room.roster.remove.cancel}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={remove.busy}
            onClick={() => void remove.confirm()}
          >
            {remove.busy
              ? Copy.room.roster.remove.working
              : Copy.room.roster.remove.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The phase slot's trigger: Invite (labelled) while the room fills, a quiet icon-only share
 * mid-solve, Share the solve once solved (Share on a phone). The labelled forms carry no icon, so
 * the widest of them fits PHASE_HOLD. */
function PhaseTrigger({
  slot,
  ...props
}: { slot: PhaseSlot } & React.ComponentProps<"button">) {
  if (slot === "share") {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        data-part="phase"
        className="hit-target-y"
        aria-label={Copy.room.share.action}
        {...props}
      >
        <Share1Icon />
      </Button>
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      data-part="phase"
      className="hit-target-y"
      {...props}
    >
      {slot === "invite" ? (
        Copy.room.phase.invite
      ) : (
        <>
          {/* On a phone the solved slot says Share, so the room's name keeps its width. */}
          <span className="max-sm:hidden">{Copy.room.phase.shareSolve}</span>
          <span className="sm:hidden">{Copy.room.share.action}</span>
        </>
      )}
    </Button>
  );
}

/** With several crews over the link and the QR, a panel can be taller than a small phone. */
const FITS =
  "max-h-(--radix-popover-content-available-height) overflow-y-auto overscroll-contain";

type Door = "room" | "game" | "people" | "phase" | "self";

/** The bar's row: 24px controls in a py-1.5 gutter, 36px at rest. */
export const TOOLBAR_ROW =
  "flex min-h-[calc(1.5rem+0.75rem)] items-center gap-2 px-2 py-1.5 sm:px-3";
/**
 * The bar holds still from the loading shell to a finished room (e2e/src/roomLayout.spec.ts):
 *
 * - The clock rides straight after the room's name, which is only as wide as it needs, so a
 *   clock that grows (a dot becoming a check, 9:59 becoming 10:00) grows into the slack after it
 *   and moves nothing already drawn.
 * - The right-hand cluster pushes itself to the far end (ml-auto) and is made of three holds of
 *   fixed size, drawn from the shell's first frame whether or not their contents have arrived:
 *   the group (faces right-aligned, so it fills toward the slack), the phase slot (its trigger
 *   left-aligned, so a longer label grows toward you without moving its start) and you.
 *
 * Everything here is shared with the loading skeleton (GameToolbarSkeleton), so the swap to the
 * live room moves nothing.
 */
const TOOLBAR_DOORS = "ml-auto flex shrink-0 items-center gap-1 sm:gap-3";
/** From `sm` both wide holds take one width: four faces and a +N, or Share the solve. */
const DESK_HOLD = "sm:w-[6.75rem]";
/** The group: two faces and a +N on a phone (64px), four and a +N from `sm`. */
const GROUP_HOLD = cx("flex w-9 shrink-0 justify-end", DESK_HOLD);
/** The phase slot: Invite and Share on a phone (48px), Share the solve from `sm`. */
const PHASE_HOLD = cx("flex w-8 shrink-0 justify-start", DESK_HOLD);
/** You: your 24px square. */
const SELF_HOLD = "flex size-5 shrink-0";
/** Pencil: a 24px toggle beside your square, held empty for a spectator and a finished room. */
const PENCIL_HOLD = "relative flex size-5 shrink-0";
/** The keys button comes at the first touch, or never, so it has no hold: it stands in the slack at the end
 * of the phase slot, a gap before pencil, and nothing moves for it. It is over the frame under the bar, so its
 * box is whole. */
const KEYS_PLACE = "absolute right-full top-0 z-1 mr-3 flex";
/** The name hugs its text, so the clock's start is the name's end. */
const NAME_HOLD = "flex min-w-0";

/** The bar's resting geometry before the room arrives: the same row, the same holds, each block no
 * taller than the 24px control it stands for. LiveApp's loading shell draws it. */
export function GameToolbarSkeleton() {
  return (
    <header className={TOOLBAR_ROW}>
      <Skeleton className="size-5" />
      <div data-part="name-hold" className={NAME_HOLD}>
        <Skeleton className="h-4 w-24" />
      </div>
      <Skeleton className="h-5 w-14" />
      <div data-part="doors" className={TOOLBAR_DOORS}>
        <div data-hold="group" className={GROUP_HOLD}>
          <Skeleton className="h-5 w-10" />
        </div>
        <div data-hold="phase" className={PHASE_HOLD} />
        <div data-hold="pencil" className={PENCIL_HOLD} />
        <div data-hold="self" className={SELF_HOLD}>
          <Skeleton className="size-5" />
        </div>
      </div>
    </header>
  );
}

/** Each trigger's 44px tap box on its 24px control (hit-target-y, styles.css): taller only, so
 * packed neighbours never steal each other's taps and the 36px row never grows. */
const FACE_TRIGGER =
  "hit-target-y flex shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

export function GameToolbar({
  title,
  timer,
  done = false,
  members,
  selfId = null,
  shareUrl,
  inviteCode = null,
  author = null,
  note,
  copyright,
  elapsedSeconds = null,
  admin = null,
  roomActions = null,
  goTo,
  onEnterParty,
  onReplayEnding,
  onPrint,
  onSettings,
  solvedShareLink,
  pencil = null,
  keys = null,
  pictured = false,
  tvOptions = null,
  round = null,
  mute = null,
  crews = null,
  onBack,
}: {
  title: string;
  /** Null until the room's time is known: its place is held, and says nothing. */
  timer: string | null;
  /** The room is solved, for surfaces with no room-actions wiring (the demo). */
  done?: boolean;
  members: readonly StackMember[];
  selfId?: string | null;
  shareUrl: string | null;
  /** The bare invite code (PROTOCOL.md §12: `GET /games/{id}` returns it to any member), for
   * the share panel's code row alongside the full link. */
  inviteCode?: string | null;
  /** The puzzle's author, for the room's facts; null where the puzzle names none. */
  author?: string | null;
  /** The maker's note and the copyright line, for the room's facts. */
  note?: string | undefined;
  copyright?: string | undefined;
  /** The shared clock in seconds, for the phase slot's first minute. */
  elapsedSeconds?: number | null;
  /** REST wiring for the host controls (end game, remove). Absent on surfaces with no live
   * mutation path (the demo), which then render no host rows at all. */
  admin?: RoomAdmin | null;
  /** The clock door's wiring (check puzzle, end game). Threaded from LiveApp only, so surfaces
   * with no live transport never grow a check control (R8). */
  roomActions?: RoomActions | null;
  /** Go to a person's square: who has a live cursor, and the jump. */
  goTo?: { targets: ReadonlySet<string>; run: (userId: string) => void };
  /** Enters party mode (the `?party=1` projector). Absent, the row does not render. */
  onEnterParty?: (() => void) | undefined;
  /** Plays what the puzzle ends with once more. Absent where there is nothing of it to replay. */
  onReplayEnding?: (() => void) | undefined;
  /** Opens the print options (print/PrintOptions.tsx). Absent where the reader is offered no Print. */
  onPrint?: (() => void) | undefined;
  /** Opens Settings, from your door. */
  onSettings?: (() => void) | undefined;
  /** Mint (or return) the solve's share link (`POST /games/{id}/share`). Pass it only once the
   * room is solved: Copy, the QR and Share… then carry that link, not the invite, whose preview
   * always reads as an invitation (PROTOCOL.md §12). Absent, they carry the invite. */
  solvedShareLink?: (() => Promise<string>) | undefined;
  /** Pencil mode (D33) and its toggle. Null for a spectator and a finished room, where nothing is
   * typed; the hold stays so the bar never moves. */
  pencil?: { on: boolean; onToggle: () => void } | null | undefined;
  /** The on-screen keys of a wide screen and their button (design/solve/FRAME.md W8). Null where nobody is
   * known to touch the screen, or there is nothing to type. */
  keys?: { on: boolean; onToggle: () => void } | null | undefined;
  /** The board being solved has a maker's picture on it, so your panel has Plain grid. */
  pictured?: boolean;
  /** The room's TV switches (PROTOCOL.md §9b) while it is being solved, for the room's door under
   * its TVs; null otherwise. */
  tvOptions?: {
    readonly value: ScreenOptions;
    readonly set: (patch: Partial<ScreenOptions>) => void;
  } | null;
  /** Stepping back from the board to everyone round it (around/), which the faces then do in place of
   * opening their list. Null where there is no board to step back from. */
  round?: {
    readonly open: boolean;
    readonly toggle: (byKeyboard: boolean) => void;
    readonly yours: (() => void) | null;
  } | null;
  /** Null for a guest, whom no phone is told for, and once the game is over. */
  mute?: RoomMute | null;
  /** The reader's crews that can be invited, for the share panels. Null once the game is over. */
  crews?: CrewsInShare | null;
  onBack: () => void;
}) {
  const [door, setDoor] = useState<Door | null>(null);
  const opener = (d: Door) => (open: boolean) => setDoor(open ? d : null);
  const close = (): void => setDoor(null);
  // Show on a TV's dialog lives here, beside the doors: the room's door closes as it opens.
  const [tvOpen, setTvOpen] = useState(false);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const openShortcuts = useOpenShortcuts();
  const remove = useRemove(admin);
  const waiting = useWaiting();
  const hostHere = isHost(members, selfId);
  // One link per room link and mint (solvedShare.ts), which the share panels and the command
  // menu's rows all carry, so the mint survives a panel closing and reopening.
  const link = useMemo(
    () =>
      shareUrl === null
        ? undefined
        : createRoomShareLink(shareUrl, solvedShareLink),
    [shareUrl, solvedShareLink],
  );

  const status: GameStatus =
    roomActions?.status ?? (done ? "completed" : "ongoing");
  const sync = roomActions?.sync ?? "live";
  const spectator = roomActions?.spectator ?? false;
  const self =
    selfId === null ? undefined : members.find((m) => m.userId === selfId);
  // A member who can show the room on a TV finds Party mode in that dialog, as this screen being
  // the TV; anyone else finds it in the room's door.
  const showsOnTv = admin !== null && status !== "abandoned";
  const showOnTv = (): void => {
    close();
    setTvOpen(true);
  };
  const enterParty =
    onEnterParty === undefined
      ? undefined
      : () => {
          close();
          onEnterParty();
        };
  const others = groupOf(members, selfId);
  const solvers = members.filter(
    (m) => m.role === "host" || m.role === "solver",
  ).length;
  const company: Company = solvers > 1 ? "together" : "solo";
  const phase = roomPhase({
    status,
    players: playersHere(members),
    elapsedSeconds,
  });
  // Before the first welcome the status is a placeholder, so the slot waits for the real one.
  const slot = sync === "connecting" ? null : phaseSlot(phase);
  const clockLabel =
    timer === null
      ? undefined
      : status === "completed"
        ? Copy.room.clock.solved({ company, time: timer })
        : status === "abandoned"
          ? Copy.room.clock.ended({ time: timer })
          : Copy.room.clock.live({ connection: sync, time: timer });

  return (
    <header className={TOOLBAR_ROW}>
      <Button
        variant="ghost"
        size="icon-sm"
        data-part="back"
        onClick={onBack}
        aria-label={
          waiting.count === 0
            ? Copy.room.back
            : joinSeries([Copy.room.back, waiting.label])
        }
        className="hit-target-y"
      >
        <ChevronLeftIcon />
        {/* On a phone there is no rail to hold the count. Nothing about crews comes over a board. */}
        <BackCount />
      </Button>

      {/* The room's name is the room's door. It truncates before anything else yields; it never
          wraps. The chevron is small and quiet so the name keeps its width. */}
      <div data-part="name-hold" className={NAME_HOLD}>
        <Popover open={door === "room"} onOpenChange={opener("room")}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              data-part="room-name"
              className="hit-target-y min-w-0 shrink"
            >
              <span className="truncate text-ui font-medium text-text">
                {title}
              </span>
              <ChevronDownIcon
                aria-hidden
                className="size-3 text-text-subtle"
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className={cx("w-[18rem] gap-3", FITS)}>
            <RoomPanel
              title={title}
              author={author}
              note={note}
              copyright={copyright}
              status={status}
              checkCount={roomActions?.checkCount ?? 0}
              timer={timer}
              company={company}
              shareUrl={shareUrl}
              inviteCode={inviteCode}
              link={link}
              onEnterParty={showsOnTv ? undefined : enterParty}
              onReplayEnding={
                onReplayEnding === undefined
                  ? undefined
                  : () => {
                      close();
                      onReplayEnding();
                    }
              }
              onPrint={
                onPrint === undefined
                  ? undefined
                  : () => {
                      close();
                      onPrint();
                    }
              }
              crews={crews}
              mute={
                mute === null
                  ? null
                  : {
                      on: mute.on,
                      toggle: () => {
                        close();
                        mute.toggle();
                      },
                    }
              }
            />
            {showsOnTv && (
              <ShowOnTv
                api={admin}
                members={members}
                selfId={selfId ?? null}
                options={status === "ongoing" ? tvOptions : null}
                onShow={showOnTv}
              />
            )}
          </PopoverContent>
        </Popover>
        {admin !== null && (
          <ShowOnTvDialog
            api={admin}
            open={tvOpen && showsOnTv}
            onOpenChange={setTvOpen}
            onUseThisScreen={enterParty}
            you={
              self === undefined ? undefined : identityColor(self.color, isDark)
            }
          />
        )}
      </div>

      {/* The clock is the game's door. The connection dot and the solved check ride on it. */}
      {timer === null ? (
        <Skeleton className="h-5 w-14" />
      ) : (
        <Popover open={door === "game"} onOpenChange={opener("game")}>
          <PopoverTrigger asChild>
            <Button
              variant="secondary"
              size="sm"
              data-part="clock"
              className="hit-target-y"
              aria-label={clockLabel}
            >
              <ClockGlyph mark={clockMark(status, sync)} />
              <span
                data-part="time"
                className="font-mono text-ui text-text-muted tabular-nums"
              >
                {timer}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[17rem] gap-3">
            <ClockPanel
              timer={timer}
              actions={roomActions}
              status={status}
              company={company}
              admin={admin}
              hostHere={hostHere}
            />
          </PopoverContent>
        </Popover>
      )}

      <div data-part="doors" className={TOOLBAR_DOORS}>
        {/* Everyone else's faces are the people's door, for every member. */}
        <div data-hold="group" className={GROUP_HOLD}>
          {others.length > 0 && round !== null && (
            <button
              type="button"
              data-part="presence"
              aria-label={Copy.room.roster.label({ count: members.length })}
              aria-expanded={round.open}
              // A press by the keyboard has no pointer count, and goes on among the people.
              onClick={(e) => round.toggle(e.detail === 0)}
              className={cx(FACE_TRIGGER, "rounded-full")}
            >
              <GroupStack others={others} isDark={isDark} />
            </button>
          )}
          {others.length > 0 && round === null && (
            <Popover open={door === "people"} onOpenChange={opener("people")}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-part="presence"
                  aria-label={Copy.room.roster.label({ count: members.length })}
                  className={cx(FACE_TRIGGER, "rounded-full")}
                >
                  <GroupStack others={others} isDark={isDark} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[17rem] gap-1 p-1.5">
                <PeoplePanel
                  members={members}
                  selfId={selfId}
                  isDark={isDark}
                  hostHere={hostHere && admin !== null}
                  goToTargets={goTo?.targets ?? new Set()}
                  onGoTo={(userId) => {
                    close();
                    goTo?.run(userId);
                  }}
                  onRemove={(m) => {
                    close();
                    remove.start(m);
                  }}
                />
              </PopoverContent>
            </Popover>
          )}
        </div>

        <div data-hold="phase" className={PHASE_HOLD}>
          {slot !== null && (
            <Popover
              open={door === "phase"}
              onOpenChange={(open) => {
                // Warm the mint on open, so the Copy and Share… taps find the link in hand.
                if (open) link?.warm();
                setDoor(open ? "phase" : null);
              }}
            >
              {/* Keyed by form: a new phase draws a new trigger at the hold's start, rather than
                  re-laying the old one's contents (its icon and label) around a new box. */}
              <PopoverTrigger asChild key={slot}>
                <PhaseTrigger slot={slot} />
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className={cx("w-[19rem] gap-3", FITS)}
              >
                <SharePanel
                  shareUrl={shareUrl}
                  inviteCode={inviteCode}
                  onEnterParty={onEnterParty}
                  link={link}
                  crews={crews}
                />
              </PopoverContent>
            </Popover>
          )}
        </div>

        {/* Pencil, beside you: letters typed while it is on are guesses (D33). */}
        <div data-hold="pencil" className={PENCIL_HOLD}>
          {keys !== null && (
            <span className={KEYS_PLACE}>
              <button
                type="button"
                data-part="keys"
                aria-label={
                  keys.on ? Copy.solve.keys.hide : Copy.solve.keys.show
                }
                // The board keeps the keyboard, so a letter typed next is heard there.
                onMouseDown={(e) => e.preventDefault()}
                onClick={keys.onToggle}
                className={cx(
                  FACE_TRIGGER,
                  "hit-target-left size-5 items-center justify-center rounded-2 transition-colors",
                  keys.on
                    ? "bg-fill-quiet text-text"
                    : "text-text-muted hover:bg-fill-quiet hover:text-text",
                )}
              >
                <KeyboardIcon aria-hidden />
              </button>
            </span>
          )}
          {pencil !== null && (
            <button
              type="button"
              data-part="pencil"
              aria-label={Copy.solve.pencil.name}
              aria-pressed={pencil.on}
              onClick={pencil.onToggle}
              className={cx(
                FACE_TRIGGER,
                "size-5 items-center justify-center rounded-2 transition-colors",
                pencil.on
                  ? "pencil-on"
                  : "text-text-muted hover:bg-fill-quiet hover:text-text",
              )}
            >
              <Pencil1Icon aria-hidden />
            </button>
          )}
        </div>

        {/* You, at the far right: your square opens your door. */}
        <div data-hold="self" className={SELF_HOLD}>
          {self !== undefined && (
            <Popover open={door === "self"} onOpenChange={opener("self")}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-part="self"
                  aria-label={Copy.room.you}
                  className={cx(FACE_TRIGGER, "rounded-2")}
                >
                  <SelfSquare member={self} isDark={isDark} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[17rem] gap-2">
                <MePanel
                  self={self}
                  isDark={isDark}
                  spectator={spectator}
                  pictured={pictured}
                  onColour={
                    round?.yours == null
                      ? undefined
                      : () => {
                          close();
                          round.yours?.();
                        }
                  }
                  onShortcuts={
                    openShortcuts === null
                      ? undefined
                      : () => {
                          close();
                          openShortcuts();
                        }
                  }
                  onSettings={
                    onSettings === undefined
                      ? undefined
                      : () => {
                          close();
                          onSettings();
                        }
                  }
                />
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
      {admin !== null && <RemoveDialog remove={remove} />}
      <RoomCommands
        title={title}
        roomActions={roomActions}
        admin={admin}
        hostHere={hostHere}
        inviteCode={inviteCode}
        link={link}
        onShowOnTv={showsOnTv ? showOnTv : undefined}
        onEnterParty={onEnterParty}
        onReplayEnding={onReplayEnding}
        onPrint={onPrint}
      />
    </header>
  );
}

/**
 * The toolbar's second path: its room actions as command menu rows while the toolbar is
 * mounted (roomCommands.tsx holds the gates). Each row calls the handler its control calls, and
 * the two confirmations it can open are the toolbar's own dialogs, mounted here because the
 * popovers that hold the first path are closed while the menu is in use.
 */
function RoomCommands({
  title,
  roomActions,
  admin,
  hostHere,
  inviteCode,
  link,
  onShowOnTv,
  onEnterParty,
  onReplayEnding,
  onPrint,
}: {
  title: string;
  roomActions: RoomActions | null;
  admin: RoomAdmin | null;
  hostHere: boolean;
  inviteCode: string | null;
  /** The Share popover's one link, which the menu's copy and Share… rows carry too. */
  link: RoomShareLink | undefined;
  /** Opens the Show on a TV dialog; undefined where the room cannot be shown on a TV. */
  onShowOnTv: (() => void) | undefined;
  onEnterParty?: (() => void) | undefined;
  onReplayEnding?: (() => void) | undefined;
  onPrint?: (() => void) | undefined;
}) {
  const endGame = useEndGame(admin);
  const [confirmOpen, setConfirmOpen] = useState(false);
  useCommands(
    roomCommands({
      heading: title,
      actions: roomActions,
      hostHere,
      canEnd: admin !== null,
      link: link ?? null,
      inviteCode,
      canSystemShare: canSystemShare(),
      on: {
        confirmCheck: () => setConfirmOpen(true),
        proposeCheck: () => {
          roomActions?.onCheckPuzzle();
        },
        endGame: endGame.start,
        copy: (value, what) => {
          void copyWithToast(value, what);
        },
        share: openSystemShare,
        showOnTv: onShowOnTv,
        party: onEnterParty,
        replayEnding: onReplayEnding,
        print: onPrint,
      },
    }),
  );
  return (
    <>
      {admin !== null && <EndGameDialog endGame={endGame} showError />}
      {roomActions !== null && (
        <CheckConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          onCheckPuzzle={roomActions.onCheckPuzzle}
        />
      )}
    </>
  );
}
