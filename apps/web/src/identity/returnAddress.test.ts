// @vitest-environment happy-dom
// An invite kept through signing in, there and back, with the vendor's own client: it and the invite both
// call what they carry `code`, and the vendor's server writes over whatever was there.
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comingBack, goingAway } from "./returnAddress";
import { createSupabaseIdentity } from "./supabaseAdapter";

const INVITED = "/game/g1?code=ABCD2345&name=Ada";

const user = {
  id: "user-1",
  is_anonymous: false,
  user_metadata: {},
  email: "ada@example.com",
};
const answer = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** A page load, and the address that signing in leaves for. */
function visit() {
  let left: URL | null = null;
  const identity = createSupabaseIdentity({
    supabaseUrl: "https://auth.test",
    publishableKey: "sb_publishable_test",
    apiBase: "https://api.test",
    guestsEnabled: true,
    createClientFn: ((...given: Parameters<typeof createClient>) => {
      const client = createClient(...given);
      const signIn = client.auth.signInWithOAuth.bind(client.auth);
      client.auth.signInWithOAuth = async ({ provider, options }) => {
        const asked = await signIn({
          provider,
          options: { ...options, skipBrowserRedirect: true },
        });
        left = new URL(asked.data.url!);
        return asked;
      };
      return client;
    }) as typeof createClient,
  });
  return { identity, left: () => left! };
}

/** The vendor's server, sending somebody back: `code` is set, whatever was there (prepPKCERedirectURL). */
function sentBack(left: URL): void {
  const back = new URL(left.searchParams.get("redirect_to")!);
  back.searchParams.set("code", "11111111-2222-4333-8444-555555555555");
  window.history.replaceState(null, "", `${back.pathname}${back.search}`);
}
const here = (): string => window.location.pathname + window.location.search;

describe("an invite through signing in", () => {
  let exchange: () => Response;
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", INVITED);
    exchange = () =>
      answer({
        access_token: "a.b.c",
        refresh_token: "r",
        token_type: "bearer",
        expires_in: 3600,
        user,
      });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(exchange())),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["discord", "apple", "hisbaan"] as const)(
    "comes back from %s signed in, on the address they left",
    async (provider) => {
      const before = visit();
      await before.identity.load();
      await before.identity.signInWithProvider(provider);
      sentBack(before.left());
      const after = visit();
      expect((await after.identity.load())?.userId).toBe("user-1");
      expect(here()).toBe(INVITED);
    },
  );

  it("comes back with the invite when the sign-in fails, never with the vendor's code in its place", async () => {
    const before = visit();
    await before.identity.load();
    await before.identity.signInWithProvider("discord");
    sentBack(before.left());
    exchange = () => answer({ code: 400, msg: "spent" }, 400);
    const after = visit();
    expect(await after.identity.load()).toBeNull();
    expect(new URLSearchParams(window.location.search).get("code")).toBe(
      "ABCD2345",
    );
  });
});

describe("the two addresses", () => {
  it("leaves an address with no invite as it is, both ways", () => {
    for (const address of ["/", "/lobby?a=b%20c", "/crew/tok#top"]) {
      expect(goingAway(address)).toBe(address);
      expect(comingBack(address)).toBe(address);
    }
  });

  it("carries the invite under a name of its own", () => {
    expect(goingAway("/game/g1?code=ABCD2345")).toBe(
      "/game/g1?invite=ABCD2345",
    );
    expect(comingBack("/game/g1?invite=ABCD2345")).toBe(
      "/game/g1?code=ABCD2345",
    );
  });
});
