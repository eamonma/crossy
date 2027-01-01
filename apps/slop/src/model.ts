// The model, through the provider's own SDK: the steps' `ModelPort`, for one job at a time. It names no
// model. What it is told of the person is what the steps put in the message: the words, the size and the
// level (design/slop/ARCHITECTURE.md section 4).
import Anthropic from "@anthropic-ai/sdk";
import { setTimeout as wait } from "node:timers/promises";
import type { ModelCall, ModelReply } from "@crossy/slop";
import type { Config, Price } from "./config";
import { codeIn, note } from "./log";

export interface Model {
  /** Never rejects. When `signal` fires the call is let go, and comes back as dropped. */
  ask(call: ModelCall, signal: AbortSignal): Promise<ModelReply>;
  /** The most a call could cost, in US dollars, whatever becomes of it. */
  most(call: ModelCall): number;
}

/** Past this a call has hung. The longest seen, a whole 15 by 15 written at once, took 70 seconds. */
const LONGEST_MS = 100_000;
/** Twice the longest answer seen, thinking included. */
const MOST_TOKENS = 16_000;
/** A show is the longest answer there is: up to 11,000 tokens in 96 seconds, and once 18,000 in 149. */
const STAGING = { ms: 240_000, tokens: 24_000 } as const;
const isStaging = ({ task }: ModelCall): boolean =>
  task === "stage" || task === "again";
const mostTokens = (call: ModelCall): number =>
  isStaging(call) ? STAGING.tokens : MOST_TOKENS;
/** What one picture can count for, whatever its size: the API makes a larger one smaller. */
const PICTURE_TOKENS = 5_000;
/** What the API reads that is not in the call: how an answer is to be formed, and the like. A guess, high. */
const UNSAID_TOKENS = 1_000;
/** How long a busy API is left alone before the steps try once more: what it asks for, up to `pauseMs`. */
const PAUSE_MS = 4_000;
const USUAL_PAUSE_MS = 1_000;

const text = { type: "string" };
const list = (items: object): object => ({ type: "array", items });
/** Every field may be left out but those in `required`. */
const form = (
  properties: Record<string, object>,
  required: readonly string[] = Object.keys(properties),
): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
/**
 * The two answers that always have the same fields are held to them. The rest are lists by entry or by
 * number, so each board would be a form of its own, and a new form is slow the first time it is used.
 */
const FORMS: Partial<Record<ModelCall["task"], Record<string, unknown>>> = {
  words: form(
    {
      verdict: { type: "string", enum: ["make", "turn", "refuse", "nothing"] },
      names: list(text),
      title: text,
      idea: text,
      turned: { anyOf: [text, { type: "null" }] },
      words: list(form({ written: text })),
    },
    ["verdict"],
  ),
  pick: form({ bad: list(form({ w: text, k: text })), names: list(text) }),
};

type Used = Pick<ModelReply, "tokensIn" | "tokensCached" | "tokensOut" | "usd">;

/** What a message cost. How much was written is said at its end, so until then it is the most it can be. */
function usedBy(
  { usage, stop_reason }: Pick<Anthropic.Message, "usage" | "stop_reason">,
  price: Price,
  most: number,
): Used {
  const read = usage.cache_read_input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  const fresh = usage.input_tokens;
  const out = usage.output_tokens;
  const written = typeof stop_reason === "string" ? out : most;
  return {
    tokensIn: fresh + write + read,
    tokensCached: read,
    tokensOut: out,
    usd:
      (fresh * price.in +
        write * price.write +
        read * price.read +
        written * price.out) /
      1_000_000,
  };
}

const usedNothing = { tokensIn: 0, tokensCached: 0, tokensOut: 0 } as const;

/** No token is less than a byte of what is sent. */
const mostOf = (call: ModelCall, price: Price): number => {
  const { task, system, user, pictures = [] } = call;
  const form = FORMS[task];
  const sent = [system, user, form === undefined ? "" : JSON.stringify(form)];
  const bytes = sent.reduce((sum, one) => sum + Buffer.byteLength(one), 0);
  return (
    ((bytes + pictures.length * PICTURE_TOKENS + UNSAID_TOKENS) *
      Math.max(price.in, price.write, price.read) +
      mostTokens(call) * price.out) /
    1_000_000
  );
};

/** The pictures first, which is how they are read best. */
const contentOf = ({
  user,
  pictures = [],
}: ModelCall): Anthropic.MessageParam["content"] =>
  pictures.length === 0
    ? user
    : [
        ...pictures.map(({ png }): Anthropic.ImageBlockParam => ({
          type: "image",
          source: { type: "base64", media_type: "image/png", data: png },
        })),
        { type: "text", text: user },
      ];

const ENDED: Partial<Record<Anthropic.StopReason, ModelReply["ended"]>> = {
  end_turn: "done",
  refusal: "refused",
};

export function openModel(
  { apiKey, models }: Pick<Config, "apiKey" | "models">,
  {
    baseURL,
    longestMs,
    pauseMs = PAUSE_MS,
  }: {
    readonly baseURL?: string;
    readonly longestMs?: number;
    readonly pauseMs?: number;
  } = {},
): Model {
  const client = new Anthropic({
    apiKey,
    authToken: null,
    ...(baseURL !== undefined && { baseURL }),
    // The steps try once more themselves and count what each try cost.
    maxRetries: 0,
    // Its own log lines and spans can hold what was sent (INV-S11).
    logLevel: "off",
    openTelemetry: false,
  });

  return {
    most: (call) => mostOf(call, models[call.model].price),
    async ask(call, signal) {
      if (signal.aborted)
        return { ended: "dropped", text: "", ...usedNothing, usd: 0 };
      const { name, price } = models[call.model];
      const format = FORMS[call.task];
      const either = AbortSignal.any([
        signal,
        AbortSignal.timeout(
          longestMs ?? (isStaging(call) ? STAGING.ms : LONGEST_MS),
        ),
      ]);
      const stream = client.messages.stream(
        {
          model: name,
          max_tokens: mostTokens(call),
          thinking: { type: "adaptive" },
          system: [
            {
              type: "text",
              text: call.system,
              cache_control: { type: "ephemeral" },
            },
          ],
          messages: [{ role: "user", content: contentOf(call) }],
          output_config: {
            effort: call.effort,
            ...(format !== undefined && {
              format: { type: "json_schema", schema: format },
            }),
          },
        },
        { signal: either },
      );
      try {
        const said = await stream.finalMessage();
        return {
          // A refusal comes as an ordinary answer, so why it stopped is read before what it says.
          ended: ENDED[said.stop_reason ?? "end_turn"] ?? "dropped",
          text: said.content
            .map((block) => (block.type === "text" ? block.text : ""))
            .join(""),
          ...usedBy(said, price, mostTokens(call)),
        };
      } catch (error) {
        if (!signal.aborted) {
          note("call dropped", { task: call.task, ...whyDropped(error) });
          await wait(pauseFor(error, pauseMs), undefined, { signal }).catch(
            () => {},
          );
        }
        const begun = stream.currentMessage;
        const used =
          begun === undefined
            ? {
                ...usedNothing,
                usd: wasNeverTaken(error) ? 0 : mostOf(call, price),
              }
            : usedBy(begun, price, mostTokens(call));
        return { ended: "dropped", text: "", ...used };
      }
    },
  };
}

/** Codes of a socket that never opened, so nothing was sent. */
const NEVER_LEFT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

/**
 * Whether the API cannot have charged for a call it said nothing to: it answered with an error of its own
 * before beginning, or was never reached. A gateway's error is not the API's, and says nothing of what the
 * API did.
 */
function wasNeverTaken(error: unknown): boolean {
  if (!(error instanceof Anthropic.APIError)) return false;
  const { status, type } = error as { status?: number; type?: unknown };
  if (status !== undefined) return status < 500 || codeIn(type) !== null;
  for (let at: unknown = error; at instanceof Error; at = at.cause)
    if (NEVER_LEFT.has(String((at as { code?: unknown }).code))) return true;
  return false;
}

function whyDropped(error: unknown): Record<string, string | number> {
  if (!(error instanceof Anthropic.APIError)) return { type: "unknown" };
  const { status, type } = error as { status?: number; type?: unknown };
  return {
    type: codeIn(type) ?? error.constructor.name,
    ...(status !== undefined && { status }),
  };
}

/** Nothing for a call that would fail the same way again. */
function pauseFor(error: unknown, most: number): number {
  if (!(error instanceof Anthropic.APIError)) return 0;
  const status = error.status as number | undefined;
  if (status !== undefined && status >= 400 && status < 500 && status !== 429)
    return 0;
  const asked = Number(error.headers?.get("retry-after") ?? NaN) * 1000;
  return Math.min(most, Number.isFinite(asked) ? asked : USUAL_PAUSE_MS);
}
