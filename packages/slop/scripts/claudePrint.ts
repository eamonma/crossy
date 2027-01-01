// The model, through `claude -p`: whoever runs the command is already signed in to it, so no key is asked
// for or read. A service brings an adapter of its own.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelCall, ModelPort, ModelReply } from "../src/index";

/** Past this a call has hung. A show staged again, with its stills to look at, has taken two minutes. */
const LONGEST_MS = 300_000;

const DROPPED: ModelReply = {
  ended: "dropped",
  text: "",
  tokensIn: 0,
  tokensCached: 0,
  tokensOut: 0,
  usd: 0,
};

interface Printed {
  readonly result?: string;
  readonly is_error?: boolean;
  readonly stop_reason?: string;
  readonly total_cost_usd?: number;
  readonly usage?: {
    readonly input_tokens?: number;
    readonly cache_creation_input_tokens?: number;
    readonly cache_read_input_tokens?: number;
    readonly output_tokens?: number;
  };
}

/** What the command printed, as a reply. The price is the list price it works out itself. */
export function readPrinted(out: string): ModelReply {
  let said: Printed;
  try {
    said = JSON.parse(out) as Printed;
  } catch {
    return DROPPED;
  }
  const { usage = {}, result = "" } = said;
  const cached = usage.cache_read_input_tokens ?? 0;
  const refused = said.stop_reason === "refusal";
  const whole =
    said.is_error !== true &&
    result !== "" &&
    said.stop_reason !== "max_tokens";
  return {
    ended: refused ? "refused" : whole ? "done" : "dropped",
    text: result,
    tokensIn:
      (usage.input_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      cached,
    tokensCached: cached,
    tokensOut: usage.output_tokens ?? 0,
    usd: said.total_cost_usd ?? 0,
  };
}

/** The last thing said, of a stream of them. Only a stream takes a picture. */
export const lastOf = (out: string): string =>
  out.split("\n").findLast((line) => line.includes('"type":"result"')) ?? "";

/** A message with its pictures first, as the command reads one. */
const messageOf = ({ user, pictures = [] }: ModelCall): string =>
  `${JSON.stringify({
    type: "user",
    message: {
      role: "user",
      content: [
        ...pictures.map(({ png }) => ({
          type: "image",
          source: { type: "base64", media_type: "image/png", data: png },
        })),
        { type: "text", text: user },
      ],
    },
  })}\n`;

/** `heard` is told of each call as it was asked and answered, for a folder outside the repository. */
export function claudePrint(
  models: Readonly<Record<ModelCall["model"], string>>,
  heard?: (call: ModelCall, reply: ModelReply) => void,
): ModelPort {
  // An empty folder, so no project's own instructions are read.
  const cwd = mkdtempSync(join(tmpdir(), "slop-"));
  return {
    // The command does not say beforehand, so only what was used is looked at.
    most: () => 0,
    ask: (call) =>
      new Promise((resolve) => {
        const child = spawn(
          "claude",
          [
            "-p",
            ...["--model", models[call.model]],
            ...["--effort", call.effort],
            ...["--tools", ""],
            ...["--setting-sources", ""],
            "--strict-mcp-config",
            "--no-session-persistence",
            ...["--system-prompt", call.system],
            ...["--input-format", "stream-json"],
            ...["--output-format", "stream-json"],
            "--verbose",
          ],
          { cwd, stdio: ["pipe", "pipe", "ignore"] },
        );
        const timer = setTimeout(() => child.kill(), LONGEST_MS);
        let out = "";
        const end = (reply: ModelReply): void => {
          clearTimeout(timer);
          heard?.(call, reply);
          resolve(reply);
        };
        child.stdout.on(
          "data",
          (chunk: Buffer) => (out += chunk.toString("utf8")),
        );
        child.on("error", () => end(DROPPED));
        child.on("close", () => end(readPrinted(lastOf(out))));
        child.stdin.on("error", () => {});
        child.stdin.end(messageOf(call));
      }),
  };
}
