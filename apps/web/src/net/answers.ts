// What a call to the API came to, for the surfaces that have a sentence for every answer: a value, or why
// there is none, and never a throw. `why` is the server's own code where the surface knows it, or one of
// a few kinds that any call can meet.

/** An answer that has not come by now is not waited for. The call may have landed all the same. */
export const WAIT_MS = 20_000;

export type AnyWhy =
  /** The network, or a server that did not answer. */
  | "offline"
  /** Asked too often. */
  | "busy"
  | "signedOut"
  /** The route is not there for this account. */
  | "notOpen"
  /** Nothing a screen has words for: a route that is not there, a body that cannot be read. */
  | "unknown";

export type Answer<T, No> =
  { readonly ok: true; readonly value: T } | ({ readonly ok: false } & No);

/** `Body` is what the refusal's body may carry beside its code. */
export type WhyNotOf<Code extends string, Body> =
  | { readonly why: Code; readonly body: Partial<Body> }
  | { readonly why: AnyWhy; readonly body?: undefined };

export interface Answers<Code extends string, Body> {
  /** `read` answers null for a body that is not what the route promises. */
  readonly of: <T>(
    asked: Promise<Response>,
    read: (body: unknown, response: Response) => T | null,
  ) => Promise<Answer<T, WhyNotOf<Code, Body>>>;
  readonly refusalOf: (response: Response) => Promise<WhyNotOf<Code, Body>>;
}

/** A reader of answers for a surface that knows these codes. */
export function answersWith<Code extends string, Body>(
  codes: readonly Code[],
): Answers<Code, Body> {
  const known: ReadonlySet<string> = new Set(codes);
  const refusalOf = async (
    response: Response,
  ): Promise<WhyNotOf<Code, Body>> => {
    if (response.status === 401) return { why: "signedOut" };
    const body = (await response.json().catch(() => null)) as
      (Partial<Body> & { readonly error?: string }) | null;
    // A code first: some that a surface knows are the server saying "not now", with a 503 or a 429.
    if (body?.error !== undefined && known.has(body.error))
      return { why: body.error as Code, body };
    if (response.status === 429) return { why: "busy" };
    if (response.status >= 500) return { why: "offline" };
    return { why: response.status === 404 ? "notOpen" : "unknown" };
  };
  return {
    refusalOf,
    of: async (asked, read) => {
      try {
        const response = await asked;
        if (!response.ok) return { ok: false, ...(await refusalOf(response)) };
        const value = read(
          response.status === 204 ? undefined : await response.json(),
          response,
        );
        return value === null
          ? { ok: false, why: "unknown" }
          : { ok: true, value };
      } catch {
        return { ok: false, why: "offline" };
      }
    },
  };
}

/** For a route that answers with nothing. */
export const nothing = (): true => true;
