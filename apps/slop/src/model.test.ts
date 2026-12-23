import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelCall } from "@crossy/slop";
import { openModel } from "./model";
import { startMessagesServer } from "./testing/messagesServer";
import type { MessagesServer, Said, Sent } from "./testing/messagesServer";

const CALL: ModelCall = {
  task: "pick",
  model: "main",
  effort: "low",
  system: "You read the answers.",
  user: "PIGEON",
};
const MODELS = {
  main: { name: "writer", price: { in: 4, out: 20, read: 0.2, write: 5 } },
  small: { name: "solver", price: { in: 1, out: 5, read: 0.1, write: 1.25 } },
};
const NEVER = new AbortController().signal;

let server: MessagesServer | null = null;
afterEach(async () => {
  vi.restoreAllMocks();
  await server?.close();
  server = null;
});

async function against(
  answer: Said | ((sent: Sent, nth: number) => Said),
  waits: { readonly longestMs?: number; readonly pauseMs?: number } = {},
) {
  server = await startMessagesServer(
    typeof answer === "function" ? answer : () => answer,
  );
  const lines: string[] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    vi.spyOn(console, level).mockImplementation(
      (...args) => void lines.push(args.join(" ")),
    );
  const model = openModel(
    { apiKey: "key-one", models: MODELS },
    { baseURL: server.url, pauseMs: 1, ...waits },
  );
  return { model, server, lines };
}

describe("a call to the model", () => {
  it("sends the instructions to be cached, what was asked after them, the effort, and nobody's name", async () => {
    const { model, server } = await against({ text: '{"bad": []}' });
    const reply = await model.ask(CALL, NEVER);
    expect(reply).toMatchObject({ ended: "done", text: '{"bad": []}' });
    const [sent] = server.sent;
    expect(sent).toEqual({
      model: "writer",
      max_tokens: expect.any(Number),
      stream: true,
      thinking: { type: "adaptive" },
      system: [
        {
          type: "text",
          text: CALL.system,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: "PIGEON" }],
      output_config: { effort: "low", format: expect.any(Object) },
    });
    expect(JSON.stringify(server.headers[0])).toContain("key-one");
    await model.ask({ ...CALL, model: "small", task: "cold" }, NEVER);
    expect(server.sent[1]!.model).toBe("solver");
  });

  it("holds the answer to a form where the form is always one, and not where its fields are the board's", async () => {
    const { model, server } = await against({ text: "{}" });
    const tasks = [
      "words",
      "pick",
      "write",
      "fix",
      "verify",
      "cold",
      "half",
    ] as const;
    for (const task of tasks) await model.ask({ ...CALL, task }, NEVER);
    const formed = tasks.filter(
      (_, i) => server.sent[i]!.output_config?.format !== undefined,
    );
    expect(formed).toEqual(["words", "pick"]);
    // The API takes no object that leaves the door open for more fields.
    const objects = JSON.stringify(server.sent).match(/"type":"object"/g)!;
    const closed = JSON.stringify(server.sent).match(
      /"additionalProperties":false/g,
    )!;
    expect(closed).toHaveLength(objects.length);
  });

  it("is priced by what was read, cached and written, at the prices set for that model", async () => {
    const usage = {
      input_tokens: 1000,
      cache_creation_input_tokens: 2000,
      cache_read_input_tokens: 3000,
      output_tokens: 500,
    };
    const { model } = await against({ text: "{}", usage });
    const main = await model.ask(CALL, NEVER);
    expect(main).toMatchObject({
      tokensIn: 6000,
      tokensCached: 3000,
      tokensOut: 500,
    });
    expect(main.usd).toBeCloseTo((4000 + 10_000 + 600 + 10_000) / 1e6, 10);
    const small = await model.ask({ ...CALL, model: "small" }, NEVER);
    expect(small.usd).toBeCloseTo((1000 + 2500 + 300 + 2500) / 1e6, 10);
  });

  it("that the model would not answer is refused, whatever it had begun to say", async () => {
    const { model } = await against({ text: '{"bad": [', stop: "refusal" });
    expect(await model.ask(CALL, NEVER)).toMatchObject({
      ended: "refused",
      tokensIn: 100,
    });
  });

  it("cut off at its longest is dropped, and costs what it cost", async () => {
    const { model } = await against({ text: '{"bad": [', stop: "max_tokens" });
    const reply = await model.ask(CALL, NEVER);
    expect(reply.ended).toBe("dropped");
    expect(reply.usd).toBeGreaterThan(0);
  });
});

describe("a call that goes wrong is dropped, and never thrown (INV-S11)", () => {
  for (const [name, said, code] of [
    ["busy", { status: 529, type: "overloaded_error" }, "overloaded_error"],
    ["too many", { status: 429, type: "rate_limit_error" }, "rate_limit_error"],
    [
      "a wrong key",
      { status: 401, type: "authentication_error" },
      "status=401",
    ],
    ["an error half way", { broke: "overloaded_error" }, "overloaded_error"],
    ["a line that is cut", { cut: '{"bad": [' }, "type="],
  ] as const satisfies readonly (readonly [string, Said, string])[])
    it(`${name}: once, with its code in the log and nothing that was sent or said`, async () => {
      const { model, server, lines } = await against(said);
      expect(await model.ask(CALL, NEVER)).toMatchObject({ ended: "dropped" });
      // One more try is the steps' to make, and theirs alone.
      expect(server.sent).toHaveLength(1);
      expect(lines.join("\n")).toContain(code);
      for (const secret of ["PIGEON", "bad", "key-one", "read the answers"])
        expect(lines.join("\n")).not.toContain(secret);
    });

  it("what had been read before the line was cut is paid for", async () => {
    const { model } = await against({
      cut: "{",
      usage: { input_tokens: 5000 },
    });
    const reply = await model.ask(CALL, NEVER);
    expect(reply.tokensIn).toBe(5000);
    expect(reply.usd).toBeCloseTo((5000 * 4 + 20) / 1e6, 10);
  });

  it("nobody listening", async () => {
    const { model, server } = await against({ text: "{}" });
    await server.close();
    expect((await model.ask(CALL, NEVER)).ended).toBe("dropped");
  });

  it("a busy one is given a moment before the next try, as long as it asks for up to a limit", async () => {
    const { model } = await against(
      (_, nth) => ({
        status: 429,
        type: "rate_limit_error",
        after: nth === 0 ? "0.2" : "3600",
      }),
      { pauseMs: 400 },
    );
    const took = async (): Promise<number> => {
      const from = performance.now();
      await model.ask(CALL, NEVER);
      return performance.now() - from;
    };
    const asked = await took();
    expect(asked).toBeGreaterThan(190);
    expect(asked).toBeLessThan(390);
    const most = await took();
    expect(most).toBeGreaterThan(390);
    expect(most).toBeLessThan(2000);
  });

  it("one that says nothing for too long", async () => {
    const { model } = await against("silence", { longestMs: 100 });
    expect((await model.ask(CALL, NEVER)).ended).toBe("dropped");
  });

  it("one whose job is over is let go at once, and with no pause", async () => {
    const { model } = await against("silence", { pauseMs: 60_000 });
    const job = new AbortController();
    const reply = model.ask(CALL, job.signal);
    setTimeout(() => job.abort(), 50);
    expect((await reply).ended).toBe("dropped");
    expect((await model.ask(CALL, job.signal)).ended).toBe("dropped");
  });
});
