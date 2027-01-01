// `pnpm --filter @crossy/slop-service fake-model`: a stand-in for the model's API on PORT, so the maker can
// be run whole with no key and at no cost. Set the maker's ANTHROPIC_BASE_URL to where it listens. The
// puzzles are real grids with clues that say nothing. PAUSE_MS is how long it thinks before each answer, for
// a wait long enough to watch.
//
// On HOLD_PORT it is told what to keep to itself: a request for /write holds the clues, and one for / lets
// everything go. So a test can look at a wait for as long as it needs, on any machine, and no longer.
import { createServer } from "node:http";
import { setTimeout as pause } from "node:timers/promises";
import { openBrain, taskOf } from "../src/testing/brain";
import { askedIn, startMessagesServer } from "../src/testing/messagesServer";

const brain = openBrain();
const pauseMs = Number(process.env["PAUSE_MS"] ?? "0");
let held = "";
let go = (): void => undefined;
let gone = Promise.resolve();
if (process.env["HOLD_PORT"] !== undefined)
  createServer((req, res) => {
    go();
    held = (req.url ?? "/").slice(1);
    if (held !== "") gone = new Promise((resolve) => (go = resolve));
    res.end();
  }).listen(Number(process.env["HOLD_PORT"]), "127.0.0.1");

const server = await startMessagesServer(
  async ({ system, messages }) => {
    const said = { system: system[0]!.text, user: askedIn({ messages }) };
    await pause(pauseMs);
    if (taskOf(said) === held) await gone;
    return { text: JSON.stringify(brain(said)) };
  },
  { port: Number(process.env["PORT"] ?? "8795") },
);
console.log(`stand-in model on ${server.url}`);
