// `pnpm --filter @crossy/slop-service fake-model`: a stand-in for the model's API on PORT, so the maker can
// be run whole with no key and at no cost. Set the maker's ANTHROPIC_BASE_URL to where it listens. The
// puzzles are real grids with clues that say nothing. PAUSE_MS is how long it thinks before each answer, for
// a wait long enough to watch.
import { setTimeout as pause } from "node:timers/promises";
import { openBrain } from "../src/testing/brain";
import { startMessagesServer } from "../src/testing/messagesServer";

const brain = openBrain();
const pauseMs = Number(process.env["PAUSE_MS"] ?? "0");
const server = await startMessagesServer(
  async ({ system, messages }) => {
    await pause(pauseMs);
    return {
      text: JSON.stringify(
        brain({ system: system[0]!.text, user: messages[0]!.content }),
      ),
    };
  },
  { port: Number(process.env["PORT"] ?? "8795") },
);
console.log(`stand-in model on ${server.url}`);
