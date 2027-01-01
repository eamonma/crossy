// The website's one speaker, and the piece played through it. Nothing here runs, and nothing is fetched, while the
// switch is off.
//
// A browser lets a page sound only from a press, and some let it begin in no other way. So the first press in a
// room opens the speaker and puts it to sleep again, and the finish only has to wake it. Where that does not work
// out (sound not allowed, no output, a file that did not come) the finish is silent and nothing is said of it: a
// finish that is heard late is worse than one that is not heard.
import type { Grid } from "@crossy/finish-sound";
import { bringPiece, pieceOf } from "./piece";
import type { PieceFiles } from "./piece";

/** A few frames. Past this a finish has begun without its sound. */
export const LATE_MS = 50;
/** How long a hand takes to quieten it. */
const FADE_S = 0.25;
/** How often a piece is checked against the time, and how far behind it may be: a speaker that stands still takes
 * up where it left off, with the finish long over. */
const CHECK_MS = 200;
const BEHIND_S = 0.2;

export interface Playing {
  /** Gone in a breath. */
  stop(): void;
  readonly over: Promise<void>;
}

let speaker: AudioContext | null = null;
let files: Promise<PieceFiles> | null = null;
/** How many pieces sound, or wait to. */
let busy = 0;

function open(): AudioContext | null {
  if (speaker !== null) return speaker;
  if (typeof AudioContext === "undefined") return null;
  try {
    // A phone goes on with what else it plays, and its silent switch is obeyed.
    const session = (navigator as { audioSession?: { type: string } })
      .audioSession;
    if (session !== undefined) session.type = "ambient";
    speaker = new AudioContext({ latencyHint: "interactive" });
  } catch {
    speaker = null;
  }
  return speaker;
}

function bring(ctx: AudioContext): Promise<PieceFiles> {
  files ??= bringPiece(ctx);
  // The line was down. The next press, or the next finish, asks again.
  files.catch(() => {
    files = null;
  });
  return files;
}

const resume = (ctx: AudioContext): Promise<void> =>
  ctx.state === "running" ? Promise.resolve() : ctx.resume();
/** Back to sleep, unless something sounds. */
export function restSpeaker(): void {
  if (busy === 0) void speaker?.suspend().catch(() => {});
}

/** From a press: the speaker is opened, for later. True once it has been allowed to sound. `piece`: the finish's
 * files are brought too, as they are for whoever has that switched on. */
export async function readySpeaker(piece = true): Promise<boolean> {
  const ctx = open();
  if (ctx === null) return false;
  if (piece) void bring(ctx).catch(() => {});
  try {
    await resume(ctx);
  } catch {
    return false;
  }
  const isAllowed = ctx.state === "running";
  restSpeaker();
  return isAllowed;
}

/** The finish is near: the speaker is woken for it, if it was ever opened. */
export function wakeSpeaker(): void {
  if (speaker !== null) void resume(speaker).catch(() => {});
}

/** The one speaker, awake, for somebody else who sounds through it (art/ending/sound/webSound.ts). It stays awake
 * until they let go. Null where there is none. */
export function holdSpeaker(): {
  readonly ctx: AudioContext;
  letGo(): void;
} | null {
  const ctx = open();
  if (ctx === null) return null;
  busy += 1;
  void resume(ctx).catch(() => {});
  let isHeld = true;
  return {
    ctx,
    letGo() {
      if (!isHeld) return;
      isHeld = false;
      busy -= 1;
      restSpeaker();
    },
  };
}

const inTime = <T>(coming: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((done) => {
    const timer = setTimeout(() => done(null), ms);
    void coming.then(done, () => done(null)).finally(() => clearTimeout(timer));
  });

/** Play what this puzzle sounds like, from now, or not at all if that cannot be done within `within` ms. */
export async function playPiece(
  puzzle: Grid,
  { loud = 1, within = LATE_MS }: { loud?: number; within?: number } = {},
): Promise<Playing | null> {
  const ctx = open();
  if (ctx === null) return null;
  busy += 1;
  let isOver = false;
  const end = (): void => {
    if (isOver) return;
    isOver = true;
    busy -= 1;
    restSpeaker();
  };
  const ready = await inTime(Promise.all([bring(ctx), resume(ctx)]), within);
  if (ready === null || ctx.state !== "running") {
    end();
    return null;
  }
  try {
    const { l, r } = pieceOf(ready[0], puzzle);
    const buffer = ctx.createBuffer(2, l.length, ctx.sampleRate);
    buffer.getChannelData(0).set(l);
    buffer.getChannelData(1).set(r);
    return start(ctx, buffer, loud, end);
  } catch {
    end();
    return null;
  }
}

function start(
  ctx: AudioContext,
  buffer: AudioBuffer,
  loud: number,
  end: () => void,
): Playing {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const hand = ctx.createGain();
  hand.gain.value = loud;
  source.connect(hand).connect(ctx.destination);
  let done = (): void => {};
  const over = new Promise<void>((resolve) => (done = resolve));
  const [began, at] = [performance.now(), ctx.currentTime];
  const check = setInterval(() => {
    const behind = (performance.now() - began) / 1000 - (ctx.currentTime - at);
    if (behind <= BEHIND_S) return;
    source.stop();
    finish();
  }, CHECK_MS);
  const finish = (): void => {
    clearInterval(check);
    source.disconnect();
    hand.disconnect();
    done();
    end();
  };
  source.onended = finish;
  source.start();
  return {
    over,
    stop() {
      const now = ctx.currentTime;
      hand.gain.setValueAtTime(loud, now);
      hand.gain.linearRampToValueAtTime(0, now + FADE_S);
      source.stop(now + FADE_S);
    },
  };
}
