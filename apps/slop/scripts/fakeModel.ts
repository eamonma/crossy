// `pnpm --filter @crossy/slop-service fake-model`: a stand-in for the model's API on PORT, so the maker can
// be run whole with no key and at no cost. Set the maker's ANTHROPIC_BASE_URL to where it listens. The
// puzzles are real grids with clues that say nothing.
import { openBrain } from "../src/testing/brain";
import { startMessagesServer } from "../src/testing/messagesServer";

const brain = openBrain();
const server = await startMessagesServer(
  ({ system, messages }) => ({
    text: JSON.stringify(
      brain({ system: system[0]!.text, user: messages[0]!.content }),
    ),
  }),
  { port: Number(process.env["PORT"] ?? "8795") },
);
console.log(`stand-in model on ${server.url}`);
