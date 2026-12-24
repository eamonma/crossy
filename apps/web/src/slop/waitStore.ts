// A waiting room as this screen knows it (PROTOCOL.md section 12e, "When to ask"): asked for every two
// seconds while the page can be seen, never from behind another tab, and no more once there is a game.
// What this person does shows at once, and an answer that was on its way before they did it is dropped.
import type { SlopWait } from "@crossy/protocol";
import type { pageMoments } from "../net/moments";
import type { Answer, SlopApi, WhyNot } from "./api";
import { fullAlready } from "./say";

export const ASK_MS = 2_000;

export type WaitState =
  | { readonly at: "loading" }
  /** `offline`: the last call came to nothing, and what shows is the last there was. */
  | { readonly at: "in"; readonly wait: SlopWait; readonly offline: boolean }
  /** No such waiting room, or not one this person is in. */
  | { readonly at: "gone" }
  | { readonly at: "failed"; readonly why: WhyNot };

export interface WaitDeps {
  readonly api: Pick<
    SlopApi,
    "room" | "start" | "stop" | "keepWords" | "ask" | "asking"
  >;
  readonly roomId: string;
  readonly you: string;
  readonly moments: typeof pageMoments;
  readonly seen: () => boolean;
}

export class WaitStore {
  private state: WaitState = { at: "loading" };
  private readonly listeners = new Set<() => void>();
  private tag: string | null = null;
  private asking = false;
  /** Counts what this person has done here. */
  private turn = 0;
  /** The square picked and not yet kept by the server. */
  private picked: { readonly askId: string; readonly start: number } | null =
    null;
  private sending = false;

  constructor(private readonly deps: WaitDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSnapshot = (): WaitState => this.state;

  /** Ask from now on. Returns the way to stop. */
  start(): () => void {
    const stop = this.deps.moments(() => void this.look(), ASK_MS);
    if (this.deps.seen()) void this.look();
    return stop;
  }

  async look(): Promise<void> {
    const { state } = this;
    if (this.asking || state.at === "gone") return;
    if (state.at === "in" && state.wait.gameId !== null) return;
    this.asking = true;
    const { turn } = this;
    const answer = await this.deps.api.room(this.deps.roomId, this.tag);
    this.asking = false;
    if (turn !== this.turn) return;
    if (!answer.ok) return this.failed(answer);
    const { wait, tag } = answer.value;
    this.tag = tag;
    if (wait !== null) this.show(wait);
    else if (this.state.at === "in" && this.state.offline)
      this.show(this.state.wait);
  }

  /** Pick the square to start on. */
  pick(start: number): void {
    const wait = this.wait();
    if (wait === null) return;
    this.picked = { askId: wait.ask.askId, start };
    this.show(wait);
    void this.sendPicked();
  }

  /** One at a time, and the last picked is the last sent. */
  private async sendPicked(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    let sent = this.picked;
    while (sent !== null) {
      await this.deps.api.start(this.deps.roomId, sent.start);
      if (this.picked === sent) break;
      sent = this.picked;
    }
    this.sending = false;
    this.picked = null;
    this.did();
  }

  async keepWords(wordsPrivate: boolean): Promise<Answer<true>> {
    const wait = this.wait();
    if (wait === null) return { ok: true, value: true };
    const show = (kept: boolean): void => {
      const now = this.wait();
      if (now?.ask.askId === wait.ask.askId)
        this.show({ ...now, ask: { ...now.ask, wordsPrivate: kept } });
    };
    this.did();
    show(wordsPrivate);
    const answer = await this.deps.api.keepWords(wait.ask.askId, wordsPrivate);
    this.did();
    if (!answer.ok) show(!wordsPrivate);
    return answer;
  }

  /** Stop the puzzle being made. When it was finished first, the answer has its game. */
  async stop(): Promise<Answer<SlopWait>> {
    return this.settle(await this.deps.api.stop(this.deps.roomId));
  }

  /**
   * Another try in this waiting room, in place of one that is running. That one is left alone when the
   * person has had their puzzles: stopping it would lose it and get them nothing.
   */
  async askAgain(
    request: Parameters<SlopApi["ask"]>[0],
  ): Promise<Answer<SlopWait>> {
    const state = this.wait()?.ask.state;
    if (state !== "stopped" && state !== "failed" && state !== "refused") {
      const asking = await this.deps.api.asking();
      const full = asking.ok ? fullAlready(asking.value) : null;
      if (full !== null) return { ok: false, ...full };
      const stopped = await this.stop();
      if (!stopped.ok || stopped.value.gameId !== null) return stopped;
    }
    return this.settle(await this.deps.api.ask(request, this.deps.roomId));
  }

  private settle(answer: Answer<SlopWait>): Answer<SlopWait> {
    this.did();
    if (answer.ok) this.show(answer.value);
    return answer;
  }

  /** The server has heard. What it says next is asked for whole. */
  private did(): void {
    this.turn += 1;
    this.tag = null;
  }

  private wait(): SlopWait | null {
    return this.state.at === "in" ? this.state.wait : null;
  }

  private failed(why: WhyNot): void {
    if (why.why === "SLOP_NOT_FOUND") return this.set({ at: "gone" });
    const wait = this.wait();
    this.set(
      wait === null ? { at: "failed", why } : { at: "in", wait, offline: true },
    );
  }

  private show(wait: SlopWait): void {
    const { picked } = this;
    this.set({
      at: "in",
      offline: false,
      wait:
        picked === null || picked.askId !== wait.ask.askId
          ? wait
          : {
              ...wait,
              people: wait.people.map((person) =>
                person.userId === this.deps.you
                  ? { ...person, start: picked.start }
                  : person,
              ),
            },
    });
  }

  private set(state: WaitState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
