// The baker's oven (baker.ts): what the back of a puzzle says in, its two pictures out, handed over and not copied.
import type { Baked } from "@crossy/long-player";
import { bakeWhole } from "./baker";
import type { ToBake } from "./baker";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToBake>) => void) | null;
  postMessage(baked: Baked, how: { transfer: ArrayBuffer[] }): void;
};
scope.onmessage = ({ data }) => {
  const baked = bakeWhole(data);
  scope.postMessage(baked, {
    transfer: [baked.shape.buffer, baked.coat.buffer],
  });
};
