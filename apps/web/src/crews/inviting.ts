// Inviting a crew to the puzzle this room is solving (PROTOCOL.md section 12d, "Inviting a crew midway"). A
// notification cannot be taken back, so the server hears of it only once the time to undo it has passed, as
// with leaving a crew (leaving.ts). When this page may not be here to say so later (it is hidden or closed, or
// the reader goes out of the room) the server hears of it at once. When the puzzle is over first it never does.
import type { CrewAndPuzzle, CrewBrief, RoomCrew } from "@crossy/protocol";
import { pageEnds } from "../net/pageEnds";
import type { Answer, WhyNot } from "./api";
import { UNDO_MS } from "./leaving";

export type Inviting =
  /** Nothing is on its way. `failed` is the crew that was not invited, and why where the server said. */
  | {
      readonly phase: "resting";
      readonly failed?: { readonly crew: CrewBrief; readonly why?: WhyNot };
    }
  /** Pressed, and nobody has heard. */
  | { readonly phase: "held"; readonly crew: CrewBrief }
  | { readonly phase: "sending"; readonly crew: CrewBrief }
  /** The puzzle has a crew now. `first`: another press than this one gave it. */
  | {
      readonly phase: "done";
      readonly crew: RoomCrew;
      readonly first: boolean;
    };

const RESTING: Inviting = { phase: "resting" };

export class CrewInviting {
  private state: Inviting = RESTING;
  private clock: ReturnType<typeof setTimeout> | null = null;
  private stopWatching: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();

  /** `send` asks the server and has to outlive the page. `told` hears what became of it, once. */
  constructor(
    private readonly on: {
      readonly send: (crew: CrewBrief) => Promise<Answer<CrewAndPuzzle>>;
      readonly told: (now: Inviting) => void;
    },
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly now = (): Inviting => this.state;

  invite(crew: CrewBrief): void {
    if (this.state.phase === "held" || this.state.phase === "sending") return;
    this.become({ phase: "held", crew });
    this.wait();
    this.stopWatching = pageEnds(() => void this.sendNow());
  }

  undo(): void {
    if (this.state.phase === "held") this.become(RESTING);
  }

  /** The keyboard came onto Undo, or went: the time does not run out under it. */
  hold(held: boolean): void {
    if (this.state.phase !== "held" || held === (this.clock === null)) return;
    this.stopClock();
    if (!held) this.wait();
  }

  /** Undo went off the screen, and the keyboard with it. */
  closed(): void {
    this.hold(false);
  }

  /** Forget what was said. The puzzle is over, or was taken out of its crew. */
  forget(): void {
    if (this.state.phase !== "sending" && this.state !== RESTING)
      this.become(RESTING);
  }

  /** Tell the server now, if there is something to tell it. */
  readonly sendNow = async (): Promise<void> => {
    if (this.state.phase !== "held") return;
    const { crew } = this.state;
    this.become({ phase: "sending", crew });
    const answer = await this.on
      .send(crew)
      .catch(() => ({ ok: false, why: "offline" }) as const);
    if (!answer.ok)
      this.become({ phase: "resting", failed: { crew, why: answer } });
    else if (answer.value.puzzleIn === null)
      // Another crew has the puzzle, and the reader is not in that one. Nothing is said of a crew.
      this.become({ phase: "resting", failed: { crew } });
    else {
      const has = answer.value.puzzleIn;
      this.become({
        phase: "done",
        crew: has,
        first: has.crewId !== crew.crewId,
      });
    }
    this.on.told(this.state);
  };

  private wait(): void {
    this.clock = setTimeout(() => void this.sendNow(), UNDO_MS);
  }
  private stopClock(): void {
    if (this.clock !== null) clearTimeout(this.clock);
    this.clock = null;
  }
  private become(state: Inviting): void {
    this.stopClock();
    if (state.phase !== "held") {
      this.stopWatching?.();
      this.stopWatching = null;
    }
    this.state = state;
    for (const listener of [...this.listeners]) listener();
  }
}
