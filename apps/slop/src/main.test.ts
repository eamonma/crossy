// The maker as it is run: a process of its own, the whole word list, both threads, a real Postgres as its
// own role, and the provider's SDK against a stand-in for the model. Here a signal is a real one.
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compile, migrate } from "@crossy/studio";
import { IDEA, openBrain, taskOf, TITLE, TURNS } from "./testing/brain";
import { readable, startDatabase, WORDS } from "./testing/database";
import type { Database, Job } from "./testing/database";
import { askedIn, startMessagesServer } from "./testing/messagesServer";
import type { MessagesServer } from "./testing/messagesServer";

const KEY = "the-key-nobody-sees";
/** Every word the maker logs by itself. */
const OURS =
  "slop started port taken up ask at step ms next ending why SIGTERM words grid grids crossing crude pick clues checks choose compile done true false null ending ideas stage again events cents";
let db: Database;
let api: MessagesServer;
/** What the model is waited for on, when a test holds it. */
let hold: { readonly task: string; readonly until: Promise<void> } | null =
  null;
const children: Child[] = [];

beforeAll(async () => {
  db = await startDatabase();
  const brain = openBrain();
  api = await startMessagesServer(async ({ system, messages }) => {
    const said = { system: system[0]!.text, user: askedIn({ messages }) };
    if (hold?.task === taskOf(said)) await hold.until;
    return { text: JSON.stringify(brain(said)) };
  });
});
afterAll(async () => {
  for (const child of children) child.process.kill("SIGKILL");
  await api?.close();
  await db?.stop();
});

interface Child {
  readonly process: ChildProcess;
  readonly url: string;
  /** All it has written, to both of its streams. */
  said(): string;
  readonly exit: Promise<number | null>;
}

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

async function run(env: Record<string, string> = {}): Promise<Child> {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ["--import", "tsx", fileURLToPath(new URL("./main.ts", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env["PATH"],
        PORT: String(port),
        DATABASE_URL: db.url,
        ANTHROPIC_API_KEY: KEY,
        ANTHROPIC_BASE_URL: api.url,
        SLOP_MODEL: "writer",
        SLOP_MODEL_PRICE: "in=1 out=1 read=1 write=1",
        SLOP_SMALL_MODEL: "solver",
        SLOP_SMALL_MODEL_PRICE: "in=1 out=1 read=1 write=1",
        ...env,
      },
    },
  );
  let said = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (chunk: Buffer) => (said += chunk.toString("utf8")));
  const one: Child = {
    process: child,
    url: `http://127.0.0.1:${port}/health`,
    said: () => said,
    exit: new Promise((resolve) => child.once("exit", resolve)),
  };
  children.push(one);
  return one;
}
const well = (child: Child): Promise<void> =>
  expect
    .poll(
      () =>
        fetch(child.url).then(
          (res) => res.status,
          () => 0,
        ),
      { timeout: 30_000 },
    )
    .toBe(200);
const jobWhen = async (
  askId: string,
  is: (job: Job) => boolean,
): Promise<Job> => {
  let job: Job | undefined;
  await expect
    .poll(
      async () => {
        job = await db.job(askId);
        return job !== undefined && is(job);
      },
      { timeout: 40_000 },
    )
    .toBe(true);
  return job!;
};

describe("the maker as it is run", () => {
  it("stopped in the middle by a real SIGTERM, and carried on by the next: a real grid, and nothing told", async () => {
    let go = (): void => {};
    hold = { task: "write", until: new Promise((resolve) => (go = resolve)) };
    const first = await run();
    await well(first);
    const askId = await db.ask();
    const settled = await jobWhen(askId, (job) => job.state === "clues");
    expect(settled.mask).toHaveLength(9);
    expect(settled.patterns.length).toBeGreaterThan(0);

    const from = Date.now();
    first.process.kill("SIGTERM");
    expect(await first.exit).toBe(0);
    expect(Date.now() - from).toBeLessThan(3_000);
    const left = (await db.job(askId))!;
    expect(left.leased_until).toBeNull();
    expect(left.tries_by_step).toEqual({});

    hold = null;
    go();
    const second = await run();
    const job = await jobWhen(askId, ({ finished_at }) => finished_at !== null);
    expect(job).toMatchObject({
      state: "done",
      title: TITLE,
      idea: IDEA,
      mask: settled.mask,
      patterns: settled.patterns,
    });
    const document = migrate(job.document);
    compile(document);
    // The words were asked for once, by the first.
    expect(
      (await db.calls(askId)).filter((call) => call.step === "words"),
    ).toHaveLength(1);

    // It becomes a game, and its ending is staged with a look at real stills.
    const puzzleId = await db.land(askId);
    await expect
      .poll(async () => (await db.ending(puzzleId))?.show?.events[0]?.turn, {
        timeout: 20_000,
      })
      .toBe(TURNS.again);
    const shown = api.sent.at(-1)!.messages[0]!.content;
    expect(shown).toEqual([
      {
        type: "image",
        source: {
          type: "base64",
          media_type: "image/png",
          // As every PNG opens.
          data: expect.stringMatching(/^iVBORw0KGgo/),
        },
      },
      { type: "text", text: expect.stringContaining("could not do: nothing") },
    ]);

    second.process.kill("SIGTERM");
    expect(await second.exit).toBe(0);
    const told = first.said() + second.said();
    expect(told).toContain("slop step");
    // Every word in either is one of ours. An answer is not looked for: the grid is a new one each time,
    // and THIN is in "Everything", ROSS in "crossing".
    const ours = new Set(`${OURS} ${Object.keys(job).join(" ")}`.split(/[ _]/));
    const rest = [TITLE, IDEA].reduce(
      (text, known) => text.replaceAll(known, " "),
      readable(job),
    );
    for (const text of [told, rest]) {
      const words = text.replaceAll(askId, " ").match(/[A-Za-z]{3,}/g)!;
      expect(words.filter((word) => !ours.has(word))).toEqual([]);
      expect(text).not.toContain("Xq1");
    }
    for (const secret of [WORDS, TITLE, IDEA, KEY, "maker@"])
      expect(told).not.toContain(secret);
  });

  it("will not start without a setting, and says which", async () => {
    const child = await run({ SLOP_MODEL: "" });
    expect(await child.exit).toBe(1);
    expect(child.said()).toContain("SLOP_MODEL is not set");
    expect(child.said()).not.toContain(KEY);
  });
});
