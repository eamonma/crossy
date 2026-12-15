// The toolbar's room actions as command menu rows: a second path to the same handlers, behind
// the same gates. Check puzzle and End game stand exactly where the room-actions popover does
// (showRoomActions: ongoing, synced, not a spectator), End game for the host only (isHost);
// Check takes the toolbar's squares-left state and its solo-or-company path; the invite rows
// stand where the Share popover's do. Pure: the toolbar passes its derived state and handlers.
import { Copy } from "@crossy/copy/web";
import {
  CheckCircledIcon,
  CopyIcon,
  DesktopIcon,
  ExitIcon,
  Link2Icon,
  Share1Icon,
} from "@radix-ui/react-icons";
import type { GameStatus } from "@crossy/protocol";
import type { SyncState } from "../store/gameStore";
import { emptyCellsHint, showRoomActions } from "./roomActions";
import { gameGroup } from "../commands/groups";
import type { Command } from "../commands/types";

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
  shareUrl: string | null;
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
    copy: (value: string) => void;
    share: () => void;
    /** Fetch the link Share… will send, so the press that picks it can open the sheet. */
    warmShare: () => void;
    /** Absent where the toolbar has no party row. */
    party?: (() => void) | undefined;
  };
}

export function roomCommands(input: RoomCommandInput): Command[] {
  const { actions, on } = input;
  const group = gameGroup(input.heading);
  const roomActionsShown =
    actions !== null &&
    showRoomActions(actions.status, actions.spectator, actions.sync);
  const full = actions?.emptyCount === 0;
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
      label: Copy.command.game.copyLink,
      keywords: words(Copy.command.game.copyLinkKeywords),
      icon: <Link2Icon />,
      group,
      when: input.shareUrl !== null,
      run: () => {
        if (input.shareUrl !== null) on.copy(input.shareUrl);
      },
    },
    {
      id: "room.copyCode",
      label: Copy.command.game.copyCode,
      keywords: words(Copy.command.game.copyCodeKeywords),
      icon: <CopyIcon />,
      group,
      when: input.inviteCode !== null,
      run: () => {
        if (input.inviteCode !== null) on.copy(input.inviteCode);
      },
    },
    {
      id: "room.share",
      label: Copy.room.share.send,
      keywords: words(Copy.command.game.shareKeywords),
      icon: <Share1Icon />,
      group,
      when: input.shareUrl !== null && input.canSystemShare,
      prepare: on.warmShare,
      run: on.share,
    },
  ];
  if (on.party !== undefined) {
    commands.push({
      id: "room.party",
      label: Copy.command.game.party,
      keywords: words(Copy.command.game.partyKeywords),
      icon: <DesktopIcon />,
      group,
      run: on.party,
    });
  }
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
