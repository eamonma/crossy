// A stand-in for the model's API, for tests and for running the maker with no key: it takes a request, asks
// `answer` what to say, and says it as the real one does, as a stream of events.
import { createServer } from "node:http";
import type { IncomingHttpHeaders, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** The parts of a request the maker sends. */
export interface Sent {
  readonly model: string;
  readonly max_tokens: number;
  readonly stream?: boolean;
  readonly system: readonly {
    readonly text: string;
    readonly cache_control?: unknown;
  }[];
  readonly messages: readonly {
    readonly role: string;
    readonly content:
      string | readonly { readonly type: string; readonly text?: string }[];
  }[];
  readonly output_config?: {
    readonly effort?: string;
    readonly format?: unknown;
  };
  readonly [more: string]: unknown;
}
/** What was asked, without the pictures beside it. */
export const askedIn = ({ messages }: Pick<Sent, "messages">): string => {
  const { content } = messages[0]!;
  return typeof content === "string"
    ? content
    : content.map(({ text = "" }) => text).join("");
};
export interface Usage {
  readonly input_tokens: number;
  readonly cache_creation_input_tokens: number;
  readonly cache_read_input_tokens: number;
  readonly output_tokens: number;
}
export type Said =
  | {
      readonly text: string;
      readonly stop?: "end_turn" | "refusal" | "max_tokens";
      readonly usage?: Partial<Usage>;
    }
  | { readonly status: number; readonly type: string; readonly after?: string }
  /** The connection is lost after the first words. */
  | { readonly cut: string; readonly usage?: Partial<Usage> }
  /** An error in the middle of the stream. */
  | { readonly broke: string }
  /** Nothing is ever said. */
  | "silence";

const USAGE: Usage = {
  input_tokens: 100,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 10,
};

export interface MessagesServer {
  readonly url: string;
  readonly sent: Sent[];
  readonly headers: IncomingHttpHeaders[];
  close(): Promise<void>;
}

export async function startMessagesServer(
  answer: (sent: Sent, nth: number) => Said | Promise<Said>,
  { port = 0 }: { readonly port?: number } = {},
): Promise<MessagesServer> {
  const sent: Sent[] = [];
  const headers: IncomingHttpHeaders[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    req.on("end", () => {
      if (body === "") return void res.writeHead(404).end();
      const asked = JSON.parse(body) as Sent;
      headers.push(req.headers);
      void Promise.resolve(answer(asked, sent.push(asked) - 1)).then((said) =>
        say(res, asked, said),
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(port, "127.0.0.1", resolve),
  );
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    sent,
    headers,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function say(res: ServerResponse, { model }: Sent, said: Said): void {
  if (said === "silence") return;
  if ("status" in said) {
    res.writeHead(said.status, {
      "content-type": "application/json",
      ...(said.after !== undefined && { "retry-after": said.after }),
    });
    res.end(
      JSON.stringify({
        type: "error",
        error: { type: said.type, message: "what was sent: PIGEON" },
      }),
    );
    return;
  }
  const event = (type: string, more: object): void => {
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
  };
  const usage = { ...USAGE, ...("usage" in said ? said.usage : {}) };
  res.writeHead(200, { "content-type": "text/event-stream" });
  event("message_start", {
    message: {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { ...usage, output_tokens: 1 },
    },
  });
  if ("broke" in said) {
    event("error", { error: { type: said.broke, message: "PIGEON" } });
    res.end();
    return;
  }
  const text = "text" in said ? said.text : said.cut;
  event("content_block_start", {
    index: 0,
    content_block: { type: "text", text: "" },
  });
  event("content_block_delta", {
    index: 0,
    delta: { type: "text_delta", text },
  });
  if ("cut" in said) {
    setTimeout(() => res.destroy(), 20);
    return;
  }
  event("content_block_stop", { index: 0 });
  event("message_delta", {
    delta: { stop_reason: said.stop ?? "end_turn", stop_sequence: null },
    usage: { output_tokens: usage.output_tokens },
  });
  event("message_stop", {});
  res.end();
}
