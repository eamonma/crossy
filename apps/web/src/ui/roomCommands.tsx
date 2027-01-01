// The toolbar's room actions as command menu rows: a second path to the same handlers, behind
// the same gates. Check puzzle and End game stand exactly where the room-actions popover does
// (showRoomActions: ongoing, synced, not a spectator), End game for the host only (isHost);
// Check takes the toolbar's squares-left state and its solo-or-company path; the invite rows
// stand where the Share popover's do and carry its one link, so a solved room's copy and Share…
// pass on the solve's share link, never the invite. Show on a TV stands where the room's door has
// it, and Party mode, which its dialog offers, has a row only where that one is not. Pure: the
// toolbar passes its derived state and handlers.
import { Copy } from "@crossy/copy/web";
import {
  CheckCircledIcon,
  CopyIcon,
  DesktopIcon,
  ExitIcon,
  Link2Icon,
  ResetIcon,
  Share1Icon,
} from "@radix-ui/react-icons";
import { Printer, TvMinimal } from "lucide-react";
import type { GameStatus } from "@crossy/protocol";
import type { SyncState } from "../store/gameStore";
import { emptyCellsHint, showRoomActions } from "./roomActions";
import { gameGroup } from "../commands/groups";
import type { Command } from "../commands/types";
import type { RoomShareLink } from "../share/solvedShare";
import type { CopiedWhat } from "./copyToast";

/** Split a catalog keywords line into search words. */
function words(line: string): readonly string[] {
  return line.split(" ");
}

export interface RoomCommandInput {
  /** The room's name, which heads the game's group. */
  heading: string;
  /** The toolbar's room-actions state; null where the toolbar has none (R8). */
  actions: {
    status: GameStatus;
    spectator: boolean;
    sync: SyncState;
    emptyCount: number;
    solo: boolean;
    voteOpen: boolean;
  } | null;
  hostHere: boolean;
  /** The end-game REST wiring is present. */
  canEnd: boolean;
  /** The Share popover's one link (solvedShare.ts), which the copy and Share… rows carry too: the
   * invite while the room plays, a solved room's share link once it is solved. Null where the
   * page does not know the room's invite link. */
  link: RoomShareLink | null;
  inviteCode: string | null;
  /** The browser offers navigator.share. */
  canSystemShare: boolean;
  on: {
    /** Solo: open the toolbar's confirmation. */
    confirmCheck: () => void;
    /** In company: propose the check to the room, as the toolbar's hold does. */
    proposeCheck: () => void;
    /** Open the toolbar's End game confirmation. */
    endGame: () => void;
    /** Copy `value`; `what` names it for the answer, since the row has closed with the menu. */
    copy: (value: string, what: CopiedWhat) => void;
    /** Open the browser's share sheet with `url`. */
    share: (url: string) => void;
    /** Open the toolbar's Show on a TV dialog. Absent where the room cannot be shown on a TV. */
    showOnTv?: (() => void) | undefined;
    /** Absent where the toolbar has no party row. */
    party?: (() => void) | undefined;
    /** Play what the puzzle ends with once more. Absent where there is nothing of it to replay. */
    replayEnding?: (() => void) | undefined;
    /** Open the print options. Absent where the reader is offered no Print. */
    print?: (() => void) | undefined;
  };
}

export function roomCommands(input: RoomCommandInput): Command[] {
  const { actions, on } = input;
  const group = gameGroup(input.heading);
  const roomActionsShown =
    actions !== null &&
    showRoomActions(actions.status, actions.spectator, actions.sync);
  const full = actions?.emptyCount === 0;
  const { link } = input;
  const solved = link?.solved ?? false;
  // Fetch a solved room's share link when the menu opens, so the press that picks a row finds it
  // in hand and keeps its user activation.
  const warm = (): void => link?.warm();
  /** Hand the one link to `act` once it is in hand (it never rejects). */
  const passOn = (act: (url: string) => void): void => {
    if (link !== null) void link.url().then(act);
  };
  const commands: Command[] = [
    {
      id: "room.check",
      label: Copy.check.action,
      keywords: words(Copy.command.game.checkKeywords),
      icon: <CheckCircledIcon />,
      group,
      when: roomActionsShown && actions?.voteOpen !== true,
      disabled: !full,
      ...(full || actions === null
        ? {}
        : { hint: emptyCellsHint(actions.emptyCount) }),
      run: actions?.solo === true ? on.confirmCheck : on.proposeCheck,
    },
    {
      id: "room.copyLink",
      // A solved room's row copies the solve's share link, so it is named for that link.
      label: solved ? Copy.share.link.copy : Copy.command.game.copyLink,
      keywords: words(Copy.command.game.copyLinkKeywords),
      icon: <Link2Icon />,
      group,
      when: link !== null,
      prepare: warm,
      run: () => passOn((url) => on.copy(url, solved ? "link" : "inviteLink")),
    },
    {
      id: "room.copyCode",
      label: Copy.command.game.copyCode,
      keywords: words(Copy.command.game.copyCodeKeywords),
      icon: <CopyIcon />,
      group,
      // The code can only invite, so a solved room does not offer it (the Share popover's rule).
      when: input.inviteCode !== null && !solved,
      run: () => {
        if (input.inviteCode !== null) on.copy(input.inviteCode, "inviteCode");
      },
    },
    {
      id: "room.share",
      label: Copy.room.share.send,
      keywords: words(Copy.command.game.shareKeywords),
      icon: <Share1Icon />,
      group,
      when: link !== null && input.canSystemShare,
      prepare: warm,
      run: () => passOn(on.share),
    },
  ];
  if (on.showOnTv !== undefined) {
    commands.push({
      id: "room.showOnTv",
      label: Copy.remote.tv.show,
      keywords: words(Copy.command.game.showOnTvKeywords),
      icon: <TvMinimal />,
      group,
      run: on.showOnTv,
    });
  } else if (on.party !== undefined) {
    commands.push({
      id: "room.party",
      label: Copy.command.game.party,
      keywords: words(Copy.command.game.partyKeywords),
      icon: <DesktopIcon />,
      group,
      run: on.party,
    });
  }
  if (on.replayEnding !== undefined)
    commands.push({
      id: "room.replayEnding",
      label: Copy.solve.ending.replay,
      keywords: words(Copy.command.game.endingKeywords),
      icon: <ResetIcon />,
      group,
      run: on.replayEnding,
    });
  if (on.print !== undefined)
    commands.push({
      id: "room.print",
      label: Copy.print.show,
      keywords: words(Copy.print.keywords),
      icon: <Printer />,
      group,
      run: on.print,
    });
  commands.push({
    id: "room.endGame",
    label: Copy.room.endGame.action,
    keywords: words(Copy.command.game.endGameKeywords),
    icon: <ExitIcon />,
    group,
    when: roomActionsShown && input.hostHere && input.canEnd,
    run: on.endGame,
  });
  return commands;
}
