// Gilt's sounds, built off the main thread: about a second of arithmetic on a laptop (the five
// bells are most of it), which would freeze the TV's picture if it ran beside it. Each sound is
// posted as it is done, its samples transferred, not copied.
import { channels } from "../../sound/dsp";
import { buildSound, SOUND_NAMES } from "./gilt";

export interface Built {
  name: (typeof SOUND_NAMES)[number];
  chans: Float32Array[];
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ sampleRate: number }>) => void) | null;
  postMessage(
    message: Built | { done: true },
    o?: { transfer: ArrayBuffer[] },
  ): void;
};

scope.onmessage = (e) => {
  for (const name of SOUND_NAMES) {
    const chans = channels(buildSound(e.data.sampleRate, name));
    scope.postMessage(
      { name, chans },
      { transfer: chans.map((c) => c.buffer as ArrayBuffer) },
    );
  }
  scope.postMessage({ done: true });
};
