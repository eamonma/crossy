// The plan routes from the browser (PROTOCOL.md section 12f).
import { readUsage } from "@crossy/protocol";
import type { Usage } from "@crossy/protocol";
import { answersWith, nothing, WAIT_MS } from "../net/answers";
import type { Answer, WhyNotOf } from "../net/answers";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";

type Answered<T> = Answer<T, WhyNotOf<never, object>>;
const { of: answerOf } = answersWith<never, object>([]);

export interface PlanApi {
  usage(): Promise<Answered<Usage>>;
  /** The card that says the plan is now Deluxe has been closed, on every device. */
  closeCard(): Promise<Answered<true>>;
}

export function planApi(apiBase: string, bearer: Bearer): PlanApi {
  const send = (method: string, path = ""): Promise<Response> =>
    authedFetch(bearer, `${apiBase}/me/usage${path}`, {
      method,
      signal: AbortSignal.timeout(WAIT_MS),
    });
  return {
    usage: () => answerOf(send("GET"), readUsage),
    closeCard: () => answerOf(send("DELETE", "/card"), nothing),
  };
}
