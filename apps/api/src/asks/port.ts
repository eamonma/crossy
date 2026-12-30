// Telling the person asked about a clue: the two ports, and the request that asks the session to do it
// (DESIGN.md section 6, D45). A leaf, so that the app's context can name them.
import type { AskToSend, ClueRef, Device } from "@crossy/protocol";
import { pushBySession } from "../crews/push";
import type { Pushed, SessionPushConfig } from "../crews/push";

/** An ask that has just been written. */
export interface WrittenAsk {
  readonly gameId: string;
  /** The person asked. */
  readonly userId: string;
  readonly askedBy: string;
  readonly clue: ClueRef;
}

/** The port to the session. Never rejects. `sent` is 0 for somebody who is at the room, told there alone. */
export interface AskCarrier {
  tell(
    ask: AskToSend & {
      readonly userId: string;
      readonly by: string;
      readonly wasFilled: boolean;
      /** The room was told the first time, and only these devices are left. */
      readonly again?: boolean;
    },
    devices: readonly Device[],
  ): Promise<Pushed>;
}

export const createHttpAskCarrier = (
  config: SessionPushConfig,
): AskCarrier => ({
  tell: ({ gameId, ...ask }, devices) =>
    pushBySession(config, `/internal/games/${gameId}/asked`, ask, devices),
});

export interface AskTeller {
  /** Tell this person. Returns at once, and never throws. */
  written(ask: WrittenAsk): void;
  /** Resolves when nothing is under way. */
  settled(): Promise<void>;
  /** The same, for a process that is stopping: it does not wait long. */
  stop(): Promise<void>;
}
