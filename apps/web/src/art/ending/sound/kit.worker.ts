// The sounds of a show, made off the main thread, where a slow phone would hold up the picture for a third of a second.
import type { StageSound } from "@crossy/protocol/stage";
import { channels } from "../../../party/sound/dsp";
import { makeSound } from "./kit";

export interface Ask {
  readonly sampleRate: number;
  readonly sounds: readonly {
    readonly name: string;
    readonly sound: StageSound;
    readonly note: number | undefined;
  }[];
}
export interface Made {
  readonly name: string;
  readonly sides: readonly Float32Array[];
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<Ask>) => void) | null;
  postMessage(message: Made, o: { transfer: ArrayBuffer[] }): void;
};
scope.onmessage = ({ data: { sampleRate, sounds } }) => {
  for (const { name, sound, note } of sounds) {
    const sides = channels(makeSound(sampleRate, sound, note));
    scope.postMessage(
      { name, sides },
      { transfer: sides.map((side) => side.buffer as ArrayBuffer) },
    );
  }
};
