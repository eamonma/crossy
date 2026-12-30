// The painting thread. It is sent one solve at a time and answers with its picture.
import { parentPort } from "node:worker_threads";
import { draw } from "./draw";
import type { Asked } from "./solve";

parentPort!.on("message", (asked: Asked) => {
  const picture = draw(asked);
  parentPort!.postMessage(picture, [picture.buffer]);
});
