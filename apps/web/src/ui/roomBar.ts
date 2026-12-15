// The room bar's derivations (GameToolbar): four doors and a phase slot, read left to right as
// back, the room's name (the room), the clock (the game), the group (everyone else), the phase
// slot, and you at the far right. Pure, so the bar renders tested data and decides nothing.
import type { GameStatus } from "@crossy/protocol";
import type { SyncState } from "../store/gameStore";
import type { StackMember } from "./primitives";
import { showRoomActions } from "./roomActions";

/** Where the room is in its life: still filling, solving, solved, or ended by its host. */
export type RoomPhase = "filling" | "solving" | "solved" | "ended";

/** The room fills through its first minute, so the bar leads with Invite while people arrive. */
export const FILLING_SECONDS = 60;

/** Connected hosts and solvers: the people actually at the puzzle now. */
export function playersHere(members: readonly StackMember[]): number {
  return members.filter(
    (m) => m.connected && (m.role === "host" || m.role === "solver"),
  ).length;
}

export function roomPhase(input: {
  status: GameStatus;
  players: number;
  /** The shared clock in seconds; null before it starts. */
  elapsedSeconds: number | null;
}): RoomPhase {
  if (input.status === "completed") return "solved";
  if (input.status === "abandoned") return "ended";
  if (input.players < 2) return "filling";
  if ((input.elapsedSeconds ?? 0) < FILLING_SECONDS) return "filling";
  return "solving";
}

/** What the phase slot holds: Invite (labelled) while filling, a quiet icon-only share mid-solve,
 * Share the solve once solved, nothing once ended. Each opens the room's share panel. */
export type PhaseSlot = "invite" | "share" | "shareSolve";

export function phaseSlot(phase: RoomPhase): PhaseSlot | null {
  switch (phase) {
    case "filling":
      return "invite";
    case "solving":
      return "share";
    case "solved":
      return "shareSolve";
    case "ended":
      return null;
  }
}

/** The bar's parts, each a `data-part` in the markup, in reading order. */
export type BarPart =
  "back" | "room-name" | "clock" | "presence" | "phase" | "self";

export function barParts(input: {
  phase: RoomPhase;
  /** How many faces stand in the group (everyone but you). */
  others: number;
  /** Whether you are known, so your square can stand. */
  self: boolean;
}): BarPart[] {
  const parts: BarPart[] = ["back", "room-name", "clock"];
  if (input.others > 0) parts.push("presence");
  if (phaseSlot(input.phase) !== null) parts.push("phase");
  if (input.self) parts.push("self");
  return parts;
}

/** Everyone but you, by the face stack's rule: connected people, plus hosts and solvers who are
 * away (their seat persists), so past guests watching do not pile up as ghosts. */
export function groupOf(
  members: readonly StackMember[],
  selfId: string | null,
): StackMember[] {
  return members.filter(
    (m) =>
      m.userId !== selfId &&
      (m.connected || m.role === "host" || m.role === "solver"),
  );
}

/** The clock's state mark: a lit dot while live, a grey one while it connects or reconnects, a
 * check once solved, nothing once the host ended it (the bare frozen clock). */
export type ClockMark = "live" | "waiting" | "solved" | "none";

export function clockMark(status: GameStatus, sync: SyncState): ClockMark {
  if (status === "completed") return "solved";
  if (status === "abandoned") return "none";
  return sync === "live" ? "live" : "waiting";
}

/** What the clock's door offers beyond the facts: Check for hosts and solvers while the game is on
 * and synced, End game for the host where its REST wiring exists. Spectators see facts only. */
export function clockDoor(input: {
  status: GameStatus;
  spectator: boolean;
  sync: SyncState;
  hostHere: boolean;
  canEnd: boolean;
}): { check: boolean; endGame: boolean } {
  const acts = showRoomActions(input.status, input.spectator, input.sync);
  return { check: acts, endGame: acts && input.hostHere && input.canEnd };
}
