// Gilt's sounds for a sample rate, built once: in a worker where there is one, else one sound per
// idle moment on the main thread (the bells cost about 150 ms each there, so this is the fallback,
// not the path).
import type { Sound } from "../../sound/dsp";
import { buildSound, SOUND_NAMES } from "./gilt";
import type { SoundName } from "./gilt";
import type { Built } from "./build.worker";

export type Sounds = Record<SoundName, Sound>;

export function loadSounds(sampleRate: number): Promise<Sounds> {
  if (typeof Worker === "undefined") return onIdle(sampleRate);
  return new Promise((resolve) => {
    const out = {} as Sounds;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./build.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      resolve(onIdle(sampleRate));
      return;
    }
    worker.onmessage = (e: MessageEvent<Built | { done: true }>) => {
      if ("done" in e.data) {
        worker.terminate();
        resolve(out);
        return;
      }
      const [l, r] = e.data.chans as [Float32Array, Float32Array?];
      out[e.data.name] = r === undefined ? l : { l, r };
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(onIdle(sampleRate));
    };
    worker.postMessage({ sampleRate });
  });
}

function onIdle(sampleRate: number): Promise<Sounds> {
  const out = {} as Sounds;
  const wait = (): Promise<void> =>
    new Promise((resolve) =>
      typeof requestIdleCallback === "function"
        ? requestIdleCallback(() => resolve(), { timeout: 500 })
        : setTimeout(resolve, 0),
    );
  return (async () => {
    for (const name of SOUND_NAMES) {
      await wait();
      out[name] = buildSound(sampleRate, name);
    }
    return out;
  })();
}
