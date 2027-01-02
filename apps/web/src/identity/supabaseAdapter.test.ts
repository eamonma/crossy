// The Supabase adapter suite. supabase-js is never constructed for real and the network is
// never touched: a fake client is injected through createClientFn, so these tests pin the
// adapter's contract (publishable key as the key param, guest gating, captcha threading, token
// freshness, OAuth redirect) without a vendor or a socket.
import { describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import { createSupabaseIdentity, providerOf } from "./supabaseAdapter";
import type { SupabaseIdentityDeps } from "./supabaseAdapter";

type AuthChangeCb = (event: string, session: unknown) => void;

interface FakeAuthBehavior {
  getSession?: () => Promise<{ data: { session: unknown } }>;
  refreshSession?: () => Promise<{
    data: { session: unknown };
    error: unknown;
  }>;
  signInAnonymously?: (arg: unknown) => Promise<{
    data: { session: unknown };
    error: unknown;
  }>;
  signInWithOAuth?: (arg: unknown) => Promise<{ error: unknown }>;
  signInWithOtp?: (arg: unknown) => Promise<{ error: unknown }>;
  verifyOtp?: (arg: unknown) => Promise<{ error: unknown }>;
  signOut?: () => Promise<{ error: unknown }>;
}

function fakeUser(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "user-1",
    is_anonymous: false,
    user_metadata: { full_name: "Ada Lovelace" },
    email: "ada@example.com",
    ...over,
  };
}

function makeDeps(
  behavior: FakeAuthBehavior,
  extra: Partial<SupabaseIdentityDeps> = {},
): {
  deps: SupabaseIdentityDeps;
  calls: {
    createClient: ReturnType<typeof vi.fn>;
    signInAnonymously: ReturnType<typeof vi.fn>;
    signInWithOAuth: ReturnType<typeof vi.fn>;
    signInWithOtp: ReturnType<typeof vi.fn>;
    verifyOtp: ReturnType<typeof vi.fn>;
    refreshSession: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
  };
  fireAuthChange: (session: unknown, event?: string) => void;
} {
  let authCb: AuthChangeCb = () => undefined;

  const signInAnonymously = vi.fn(
    behavior.signInAnonymously ??
      (() => Promise.resolve({ data: { session: null }, error: null })),
  );
  const signInWithOAuth = vi.fn(
    behavior.signInWithOAuth ?? (() => Promise.resolve({ error: null })),
  );
  const signInWithOtp = vi.fn(
    behavior.signInWithOtp ?? (() => Promise.resolve({ error: null })),
  );
  const verifyOtp = vi.fn(
    behavior.verifyOtp ?? (() => Promise.resolve({ error: null })),
  );
  const refreshSession = vi.fn(
    behavior.refreshSession ??
      (() => Promise.resolve({ data: { session: null }, error: null })),
  );
  const signOut = vi.fn(
    behavior.signOut ?? (() => Promise.resolve({ error: null })),
  );
  const auth = {
    getSession:
      behavior.getSession ??
      (() => Promise.resolve({ data: { session: null } })),
    refreshSession,
    signInAnonymously,
    signInWithOAuth,
    signInWithOtp,
    verifyOtp,
    signOut,
    onAuthStateChange: (cb: AuthChangeCb) => {
      authCb = cb;
      return { data: { subscription: { unsubscribe: () => undefined } } };
    },
  };
  const createClient = vi.fn(() => ({ auth }));

  const deps: SupabaseIdentityDeps = {
    supabaseUrl: "https://api.crossy.party",
    publishableKey: "sb_publishable_test",
    apiBase: "https://api.crossy.party",
    guestsEnabled: true,
    createClientFn: createClient as unknown as NonNullable<
      SupabaseIdentityDeps["createClientFn"]
    >,
    currentUrl: () => ({
      origin: "https://app.test",
      pathAndQuery: "/game/g1?code=ABCD2345",
    }),
    ...extra,
  };

  return {
    deps,
    calls: {
      createClient,
      signInAnonymously,
      signInWithOAuth,
      signInWithOtp,
      verifyOtp,
      refreshSession,
      signOut,
    },
    fireAuthChange: (session: unknown, event = "SIGNED_IN") =>
      authCb(event, session),
  };
}

describe("supabase identity adapter", () => {
  it("passes the publishable key as the key param to createClient", () => {
    const { deps, calls } = makeDeps({});
    createSupabaseIdentity(deps);
    expect(calls.createClient).toHaveBeenCalledTimes(1);
    const args = calls.createClient.mock.calls[0]!;
    expect(args[0]).toBe("https://api.crossy.party");
    expect(args[1]).toBe("sb_publishable_test");
  });

  it("signInGuest refuses locally when guests are disabled, without calling the provider", async () => {
    const { deps, calls } = makeDeps({}, { guestsEnabled: false });
    const identity = createSupabaseIdentity(deps);
    const result = await identity.signInGuest({ captchaToken: "tok" });
    expect(result).toEqual({
      ok: false,
      reason: "guests_disabled",
      message: expect.any(String),
    });
    expect(calls.signInAnonymously).not.toHaveBeenCalled();
  });

  it("signInGuest threads the captcha token through to signInAnonymously", async () => {
    const { deps, calls } = makeDeps({
      signInAnonymously: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "a",
              user: fakeUser({ is_anonymous: true }),
            },
          },
          error: null,
        }),
    });
    const identity = createSupabaseIdentity(deps);
    const result = await identity.signInGuest({ captchaToken: "cap-123" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.session.isAnonymous).toBe(true);
    expect(calls.signInAnonymously).toHaveBeenCalledWith({
      options: { captchaToken: "cap-123" },
    });
  });

  it("signInGuest returns 'provider_rejected' when the provider errors (guests disabled server-side)", async () => {
    const { deps } = makeDeps({
      signInAnonymously: () =>
        Promise.resolve({
          data: { session: null },
          error: { message: "anonymous sign-ins are disabled" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    const result = await identity.signInGuest();
    expect(result).toEqual({
      ok: false,
      reason: "provider_rejected",
      message: "anonymous sign-ins are disabled",
    });
  });

  it("getAccessToken returns the current token when it is not near expiry", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { deps, calls } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "current",
              expires_at: nowSec + 3600,
              user: fakeUser(),
            },
          },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBe("current");
    expect(calls.refreshSession).not.toHaveBeenCalled();
  });

  it("getAccessToken refreshes a token that is near expiry (always-fresh for REST and the WS hello)", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { deps, calls } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "stale",
              expires_at: nowSec + 5,
              user: fakeUser(),
            },
          },
        }),
      refreshSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "fresh",
              expires_at: nowSec + 3600,
              user: fakeUser(),
            },
          },
          error: null,
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBe("fresh");
    expect(calls.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("getAccessToken is null when signed out", async () => {
    const { deps } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBeNull();
  });

  it("refreshAccessToken forces a rotation and returns the new token (recovering a server 401)", async () => {
    // No expiry shortcut: it rotates unconditionally, since the server just rejected a token
    // the client's clock still thought valid.
    const nowSec = Math.floor(Date.now() / 1000);
    const { deps, calls } = makeDeps({
      refreshSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "rotated",
              expires_at: nowSec + 3600,
              user: fakeUser(),
            },
          },
          error: null,
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.refreshAccessToken()).toBe("rotated");
    expect(calls.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("refreshAccessToken returns null when the rotation fails (a dead refresh token)", async () => {
    const { deps } = makeDeps({
      refreshSession: () =>
        Promise.resolve({
          data: { session: null },
          error: { message: "invalid refresh token" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.refreshAccessToken()).toBeNull();
  });

  it("signInWithProvider('discord') starts OAuth with a redirectTo built from the current location", async () => {
    const { deps, calls } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.signInWithProvider("discord");
    expect(calls.signInWithOAuth).toHaveBeenCalledWith({
      provider: "discord",
      options: { redirectTo: "https://app.test/game/g1?invite=ABCD2345" },
    });
  });

  it("signInWithProvider('apple') passes the apple provider string through to the vendor", async () => {
    const { deps, calls } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.signInWithProvider("apple");
    expect(calls.signInWithOAuth).toHaveBeenCalledWith({
      provider: "apple",
      options: { redirectTo: "https://app.test/game/g1?invite=ABCD2345" },
    });
  });

  it("signInWithProvider('hisbaan') maps to the custom OIDC identifier 'custom:hisbaan'", async () => {
    // The port names the product provider; the adapter's map is the one place the vendor's custom
    // OIDC id lives. It rides the standard OAuth redirect path with no special handling.
    const { deps, calls } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.signInWithProvider("hisbaan");
    expect(calls.signInWithOAuth).toHaveBeenCalledWith({
      provider: "custom:hisbaan",
      options: { redirectTo: "https://app.test/game/g1?invite=ABCD2345" },
    });
  });

  it("signInWithProvider honors an explicit redirect path", async () => {
    const { deps, calls } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.signInWithProvider("discord", "/lobby");
    expect(calls.signInWithOAuth).toHaveBeenCalledWith({
      provider: "discord",
      options: { redirectTo: "https://app.test/lobby" },
    });
  });

  it("signOut is device-local, so it never revokes another device's session (INV-11)", async () => {
    // supabase-js defaults to { scope: "global" }, which kills the user's whole
    // refresh-token family and signs the phone and extension out at their next refresh.
    // The adapter pins local scope so a sign-out here ends this device only.
    const { deps, calls } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.signOut();
    expect(calls.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("load maps the persisted session and onChange relays auth-state updates", async () => {
    const { deps, fireAuthChange } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: { access_token: "a", user: fakeUser({ id: "u9" }) },
          },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    const loaded = await identity.load();
    // R5: a permanent account's bootstrap displayName is the empty placeholder, never the
    // token-metadata name; the metadata name rides `nameSuggestion` for onboarding prefill only.
    // The chrome renders the app-DB /me name once loadProfile reconciles it.
    expect(loaded).toEqual({
      userId: "u9",
      displayName: "",
      isAnonymous: false,
      avatarUrl: null,
      provider: "unknown",
      nameSuggestion: "Ada Lovelace",
    });
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange({
      access_token: "b",
      user: fakeUser({ id: "u9", is_anonymous: true }),
    });
    // A guest keeps its "Guest" render label and never onboards, so nameSuggestion is null.
    expect(seen).toHaveBeenCalledWith(
      {
        userId: "u9",
        displayName: "Guest",
        isAnonymous: true,
        avatarUrl: null,
        provider: "unknown",
        nameSuggestion: null,
      },
      "signed_in",
    );
  });

  it("R5: a permanent account bootstraps with an empty displayName (no synthesized 'Player'), and an Apple private-relay email yields no prefill suggestion", async () => {
    const { deps } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "a",
              user: fakeUser({
                id: "u-apple",
                user_metadata: {},
                email: "abc123xyz@privaterelay.appleid.com",
              }),
            },
          },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    const loaded = await identity.load();
    expect(loaded).toEqual({
      userId: "u-apple",
      displayName: "",
      isAnonymous: false,
      avatarUrl: null,
      provider: "unknown",
      nameSuggestion: null,
    });
  });

  it("R5: the email local part becomes the onboarding prefill suggestion (nameSuggestion), never the display value, when name metadata is absent", async () => {
    const { deps } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "a",
              user: fakeUser({
                id: "u-email",
                user_metadata: {},
                email: "ada@example.com",
              }),
            },
          },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    const loaded = await identity.load();
    expect(loaded?.displayName).toBe("");
    expect(loaded?.nameSuggestion).toBe("ada");
  });

  const session = (over: Record<string, unknown> = {}): unknown => ({
    access_token: "a",
    user: fakeUser(over),
  });

  it("onChange notifies on the first session so the needs-auth gate opens (null to a session)", async () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.load();
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange(session({ id: "u1" }));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(
      {
        userId: "u1",
        displayName: "",
        isAnonymous: false,
        avatarUrl: null,
        provider: "unknown",
        nameSuggestion: "Ada Lovelace",
      },
      "signed_in",
    );
  });

  it("INITIAL_SESSION maps to 'restored': a persisted session restoring is not an interactive sign-in (ANALYTICS.md signed_in gate)", () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange(session({ id: "u1" }), "INITIAL_SESSION");
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(
      {
        userId: "u1",
        displayName: "",
        isAnonymous: false,
        avatarUrl: null,
        provider: "unknown",
        nameSuggestion: "Ada Lovelace",
      },
      "restored",
    );
  });

  it("TOKEN_REFRESHED maps to 'refreshed', never to 'signed_in'", () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    const seen = vi.fn();
    identity.onChange(seen);
    // A refresh normally carries the same identity and is suppressed outright; firing it
    // from the signed-out state surfaces the mapping so the union stays pinned.
    fireAuthChange(session({ id: "u1" }), "TOKEN_REFRESHED");
    expect(seen).toHaveBeenCalledWith(expect.anything(), "refreshed");
  });

  it("onChange suppresses a same-user re-emission (token refresh, tab refocus): the game must not churn", () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    fireAuthChange(session({ id: "u1" })); // establish current before listening
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange(session({ id: "u1" })); // same identity, fresh token
    expect(seen).not.toHaveBeenCalled();
  });

  it("onChange notifies on sign-out (a session to null)", () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    fireAuthChange(session({ id: "u1" }));
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange(null, "SIGNED_OUT");
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(null, "signed_out");
  });

  it("onChange notifies when the user changes (account switch)", async () => {
    const { deps, fireAuthChange } = makeDeps({});
    const identity = createSupabaseIdentity(deps);
    await identity.load();
    fireAuthChange(session({ id: "u1" }));
    const seen = vi.fn();
    identity.onChange(seen);
    fireAuthChange(session({ id: "u2" }));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(
      {
        userId: "u2",
        displayName: "",
        isAnonymous: false,
        avatarUrl: null,
        provider: "unknown",
        nameSuggestion: "Ada Lovelace",
      },
      "signed_in",
    );
  });

  // Email one-time code and magic link: a send step (no session yet) and two verify steps whose
  // success flows through the same onAuthStateChange path as OAuth. Provider errors map to the
  // port's reason enum so every surface renders a typed outcome, never a thrown error.
  describe("email OTP", () => {
    it("sendEmailOtp requests a code with shouldCreateUser and the /auth/confirm redirect", async () => {
      const { deps, calls } = makeDeps({});
      const identity = createSupabaseIdentity(deps);
      const result = await identity.sendEmailOtp("ada@example.com");
      expect(result).toEqual({ ok: true });
      // The redirect origin comes from the injected currentUrl (https://app.test here), the same
      // node-safe source the OAuth redirect uses, with /auth/confirm appended.
      expect(calls.signInWithOtp).toHaveBeenCalledWith({
        email: "ada@example.com",
        options: {
          shouldCreateUser: true,
          emailRedirectTo: "https://app.test/auth/confirm",
        },
      });
    });

    it("sendEmailOtp threads a captcha token into the send when present (captcha_failed cure), alongside the redirect", async () => {
      // The project's captcha is on: GoTrue rejects /otp with captcha_failed unless the send carries
      // a Turnstile token. The token rides alongside emailRedirectTo, exactly as the guest path
      // threads captchaToken into signInAnonymously, so a captcha-protected project accepts the send.
      const { deps, calls } = makeDeps({});
      const identity = createSupabaseIdentity(deps);
      const result = await identity.sendEmailOtp("ada@example.com", {
        captchaToken: "turnstile-token",
      });
      expect(result).toEqual({ ok: true });
      expect(calls.signInWithOtp).toHaveBeenCalledWith({
        email: "ada@example.com",
        options: {
          shouldCreateUser: true,
          emailRedirectTo: "https://app.test/auth/confirm",
          captchaToken: "turnstile-token",
        },
      });
    });

    it("sendEmailOtp omits the captcha token when none is given (dev/local send still works)", async () => {
      // No site key configured, so no token: the options carry only the redirect and shouldCreateUser,
      // never an undefined captchaToken key, so a project without captcha protection is unaffected.
      const { deps, calls } = makeDeps({});
      const identity = createSupabaseIdentity(deps);
      await identity.sendEmailOtp("ada@example.com");
      expect(calls.signInWithOtp).toHaveBeenCalledWith({
        email: "ada@example.com",
        options: {
          shouldCreateUser: true,
          emailRedirectTo: "https://app.test/auth/confirm",
        },
      });
    });

    it("sendEmailOtp maps a rate-limit error to 'rate_limited'", async () => {
      const { deps } = makeDeps({
        signInWithOtp: () =>
          Promise.resolve({
            error: {
              message: "email rate limit exceeded",
              code: "over_email_send_rate_limit",
              status: 429,
            },
          }),
      });
      const identity = createSupabaseIdentity(deps);
      const result = await identity.sendEmailOtp("ada@example.com");
      expect(result).toEqual({
        ok: false,
        reason: "rate_limited",
        message: "email rate limit exceeded",
      });
    });

    it("sendEmailOtp maps a status-less vendor error to 'network' (it never reached the server)", async () => {
      const { deps } = makeDeps({
        signInWithOtp: () =>
          Promise.resolve({
            error: {
              message: "Failed to fetch",
              code: undefined,
              status: undefined,
            },
          }),
      });
      const identity = createSupabaseIdentity(deps);
      const result = await identity.sendEmailOtp("ada@example.com");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("network");
    });

    it("verifyEmailOtp verifies a typed code with type 'email'; success flows through onChange, not a return", async () => {
      const { deps, calls } = makeDeps({});
      const identity = createSupabaseIdentity(deps);
      const result = await identity.verifyEmailOtp({
        email: "ada@example.com",
        token: "123456",
      });
      expect(result).toEqual({ ok: true });
      expect(calls.verifyOtp).toHaveBeenCalledWith({
        email: "ada@example.com",
        token: "123456",
        type: "email",
      });
    });

    it("verifyEmailOtp maps an expired code to 'expired'", async () => {
      const { deps } = makeDeps({
        verifyOtp: () =>
          Promise.resolve({
            error: {
              message: "Token has expired or is invalid",
              code: "otp_expired",
              status: 403,
            },
          }),
      });
      const identity = createSupabaseIdentity(deps);
      const result = await identity.verifyEmailOtp({
        email: "ada@example.com",
        token: "000000",
      });
      expect(result).toEqual({
        ok: false,
        reason: "expired",
        message: "Token has expired or is invalid",
      });
    });

    it("verifyEmailLink verifies a magic link by token_hash and type", async () => {
      const { deps, calls } = makeDeps({});
      const identity = createSupabaseIdentity(deps);
      const result = await identity.verifyEmailLink({
        tokenHash: "hash-abc",
        type: "magiclink",
      });
      expect(result).toEqual({ ok: true });
      expect(calls.verifyOtp).toHaveBeenCalledWith({
        token_hash: "hash-abc",
        type: "magiclink",
      });
    });

    it("verifyEmailLink maps a bad-code error to 'invalid_code'", async () => {
      const { deps } = makeDeps({
        verifyOtp: () =>
          Promise.resolve({
            error: {
              message: "invalid credentials",
              code: "invalid_credentials",
              status: 400,
            },
          }),
      });
      const identity = createSupabaseIdentity(deps);
      const result = await identity.verifyEmailLink({
        tokenHash: "stale",
        type: "magiclink",
      });
      expect(result).toEqual({
        ok: false,
        reason: "invalid_code",
        message: "invalid credentials",
      });
    });
  });

  // GET /me and PATCH /me over authedFetch (R5): loadProfile reconciles the session name to the
  // app-DB value and fires onChange; setDisplayName adopts the canonical value the server returns
  // and maps typed failures. fetch is stubbed so no network is touched; the bearer resolves its
  // token from the fake auth's getSession, so authedFetch's 401 refresh path is exercisable too.
  describe("profile (GET /me, PATCH /me)", () => {
    const nowSec = (): number => Math.floor(Date.now() / 1000);

    function jsonResponse(
      status: number,
      body: unknown,
      headers: Record<string, string> = {},
    ): Response {
      return new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", ...headers },
      });
    }

    // A signed-in adapter whose bearer resolves a stable token (session not near expiry).
    function signedInDeps(): { deps: SupabaseIdentityDeps } {
      const { deps } = makeDeps({
        getSession: () =>
          Promise.resolve({
            data: {
              session: {
                access_token: "tok",
                expires_at: nowSec() + 3600,
                user: fakeUser({ id: "u-me", user_metadata: {} }),
              },
            },
          }),
      });
      return { deps };
    }

    // The same, for a chosen user, also handing back the auth-event trigger.
    function makeDepsWithSession(
      id: string,
      over: Record<string, unknown> = {},
    ): ReturnType<typeof makeDeps> {
      return makeDeps({
        getSession: () =>
          Promise.resolve({
            data: {
              session: {
                access_token: "tok",
                expires_at: nowSec() + 3600,
                user: fakeUser({ id, user_metadata: {}, ...over }),
              },
            },
          }),
      });
    }

    it("loadProfile reads GET /me, adopts the app-DB name into the session, and fires onChange('refreshed') (R5)", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          jsonResponse(200, {
            userId: "u-me",
            displayName: "Real Name",
            isAnonymous: false,
            avatarUrl: null,
            needsName: false,
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load(); // bootstraps current with the empty placeholder name
        expect(identity.getSession()?.displayName).toBe("");
        const seen = vi.fn();
        identity.onChange(seen);
        const profile = await identity.loadProfile();
        expect(profile.displayName).toBe("Real Name");
        // The chrome now renders the app-DB name, not the empty bootstrap.
        expect(identity.getSession()?.displayName).toBe("Real Name");
        expect(seen).toHaveBeenCalledWith(
          expect.objectContaining({ displayName: "Real Name" }),
          "refreshed",
        );
        // The request carried the bearer.
        const call = fetchMock.mock.calls[0] as unknown as [
          string,
          RequestInit,
        ];
        const init = call[1];
        expect((init.headers as Record<string, string>).authorization).toBe(
          "Bearer tok",
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    // supabase-js re-emits the standing session on every token refresh and tab refocus. Those
    // re-emissions carry only the bootstrap shape, so they must not erase what /me reconciled:
    // a room or tray that mounts afterwards reads getSession() and would otherwise get a blank
    // name and the default five until something called loadProfile again.
    const CUSTOM_SET = ["🦆", "🌮", "🎷", "🪐", "🧀"];
    function meResponse(userId: string): Response {
      return jsonResponse(200, {
        userId,
        displayName: "Real Name",
        isAnonymous: false,
        avatarUrl: null,
        needsName: false,
        reactionSet: CUSTOM_SET,
      });
    }
    const reemitted = (
      id: string,
      over: Record<string, unknown> = {},
    ): unknown => ({
      access_token: "tok-rotated",
      expires_at: nowSec() + 3600,
      user: fakeUser({ id, user_metadata: {}, ...over }),
    });

    /** Sign in as u-me and load a `/me` carrying `extra`; `refreshed` counts the re-renders. */
    async function loadedWith(extra: Record<string, unknown>) {
      const body = { ...(await meResponse("u-me").json()), ...extra };
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(jsonResponse(200, body))),
      );
      const { deps, fireAuthChange } = makeDepsWithSession("u-me");
      const identity = createSupabaseIdentity(deps);
      await identity.load();
      const refreshed = vi.fn();
      identity.onChange(refreshed);
      const profile = await identity.loadProfile();
      return { identity, fireAuthChange, profile, refreshed };
    }

    it("puts the /me features on the session, and drops a name it does not know", async () => {
      try {
        const { identity, profile } = await loadedWith({
          features: ["studio", "tomorrow"],
        });
        expect(profile.features).toEqual(["studio"]);
        expect(identity.getSession()?.features).toEqual(["studio"]);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("keeps the features through a token refresh, and drops them for another user", async () => {
      try {
        const { identity, fireAuthChange } = await loadedWith({
          features: ["studio"],
        });
        fireAuthChange(reemitted("u-me"), "TOKEN_REFRESHED");
        expect(identity.getSession()?.features).toEqual(["studio"]);
        fireAuthChange(reemitted("u-other"), "SIGNED_IN");
        expect(identity.getSession()?.features).toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("a second /me with the same features re-renders nothing (an open room reconnects on every change)", async () => {
      for (const extra of [{ features: ["studio"] }, { features: [] }, {}]) {
        try {
          const { identity, profile, refreshed } = await loadedWith(extra);
          expect(profile.features).toEqual(extra.features ?? []);
          expect(refreshed).toHaveBeenCalledTimes(1); // the name, set and features together
          await identity.loadProfile();
          expect(refreshed).toHaveBeenCalledTimes(1);
        } finally {
          vi.unstubAllGlobals();
        }
      }
    });

    it("starts from what the account had here last time, until /me answers", async () => {
      const kept = new Map<string, string>();
      const storage = {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      };
      const me = { ...(await meResponse("u-me").json()), displayName: null };
      const answer = (features: string[]) =>
        vi.stubGlobal(
          "fetch",
          vi.fn(() => Promise.resolve(jsonResponse(200, { ...me, features }))),
        );
      const visit = async (id: string, over = {}) => {
        const { deps } = makeDepsWithSession(id, over);
        const identity = createSupabaseIdentity({ ...deps, storage });
        await identity.load();
        return identity;
      };
      try {
        answer(["studio"]);
        const first = await visit("u-me");
        expect(first.getSession()?.features).toBeUndefined();
        await first.loadProfile();

        const second = await visit("u-me");
        expect(second.getSession()?.features).toEqual(["studio"]);
        expect((await visit("u-other")).getSession()?.features).toBeUndefined();
        const guest = await visit("u-me", { is_anonymous: true });
        expect(guest.getSession()?.features).toBeUndefined();

        answer([]);
        await second.loadProfile();
        expect(second.getSession()?.features).toEqual([]);
        expect((await visit("u-me")).getSession()?.features).toBeUndefined();
        expect(kept.size).toBe(0);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("no features is no change, so a guest's first /me re-renders nothing", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() =>
          Promise.resolve(
            jsonResponse(200, {
              userId: "u-me",
              displayName: null,
              isAnonymous: true,
              avatarUrl: null,
              needsName: false,
              reactionSet: null,
              features: [],
            }),
          ),
        ),
      );
      try {
        const { deps } = makeDepsWithSession("u-me", { is_anonymous: true });
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const refreshed = vi.fn();
        identity.onChange(refreshed);
        await identity.loadProfile();
        expect(refreshed).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    // The picture is the server's to give: provider metadata is user-editable, so a URL in it is
    // never shown, whatever /me has answered so far (PROTOCOL.md section 12).
    const TOKEN_PICTURE = {
      avatar_url: "https://cdn.test/token.png",
      picture: "https://cdn.test/token.png",
    };
    const ME_PICTURE = "https://cdn.test/me.png";
    const meWithPicture = async (avatarUrl: string | null) =>
      jsonResponse(200, { ...(await meResponse("u-me").json()), avatarUrl });

    it("the picture is null until /me answers, whatever the token's metadata holds", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => meWithPicture(ME_PICTURE)),
      );
      try {
        const { deps } = makeDepsWithSession("u-me", {
          user_metadata: TOKEN_PICTURE,
        });
        const identity = createSupabaseIdentity(deps);
        expect((await identity.load())?.avatarUrl).toBeNull();
        const seen = vi.fn();
        identity.onChange(seen);
        await identity.loadProfile();
        expect(identity.getSession()?.avatarUrl).toBe(ME_PICTURE);
        // The name and the picture land in one change, so nothing is drawn twice.
        expect(seen).toHaveBeenCalledTimes(1);
        expect(seen).toHaveBeenCalledWith(
          expect.objectContaining({ avatarUrl: ME_PICTURE }),
          "refreshed",
        );
        await identity.loadProfile();
        expect(seen).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("null from /me is no picture, and a later event for the same user brings none", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => meWithPicture(null)),
      );
      try {
        const { deps, fireAuthChange } = makeDepsWithSession("u-me", {
          user_metadata: TOKEN_PICTURE,
        });
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await identity.loadProfile();
        expect(identity.getSession()?.avatarUrl).toBeNull();
        fireAuthChange(
          reemitted("u-me", { user_metadata: TOKEN_PICTURE }),
          "TOKEN_REFRESHED",
        );
        expect(identity.getSession()?.avatarUrl).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("another user signing in starts with no picture, theirs or the last one's", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => meWithPicture(ME_PICTURE)),
      );
      try {
        const { deps, fireAuthChange } = makeDepsWithSession("u-me");
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await identity.loadProfile();
        fireAuthChange(
          reemitted("u-other", { user_metadata: TOKEN_PICTURE }),
          "SIGNED_IN",
        );
        expect(identity.getSession()?.userId).toBe("u-other");
        expect(identity.getSession()?.avatarUrl).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("INV-11: a /me that fails leaves the session standing with no picture, and a later failure keeps the one /me gave", async () => {
      const fetch = vi.fn(() => Promise.resolve(jsonResponse(500, {})));
      vi.stubGlobal("fetch", fetch);
      try {
        const { deps } = makeDepsWithSession("u-me", {
          user_metadata: TOKEN_PICTURE,
        });
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await expect(identity.loadProfile()).rejects.toThrow();
        expect(identity.getSession()?.userId).toBe("u-me");
        expect(identity.getSession()?.avatarUrl).toBeNull();
        fetch.mockImplementationOnce(() => meWithPicture(ME_PICTURE));
        await identity.loadProfile();
        await expect(identity.loadProfile()).rejects.toThrow();
        expect(identity.getSession()?.avatarUrl).toBe(ME_PICTURE);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("a guest has no picture, even with a url in the metadata", async () => {
      const { deps } = makeDepsWithSession("u-me", {
        is_anonymous: true,
        user_metadata: TOKEN_PICTURE,
      });
      const identity = createSupabaseIdentity(deps);
      expect((await identity.load())?.avatarUrl).toBeNull();
    });

    for (const event of ["TOKEN_REFRESHED", "SIGNED_IN"]) {
      it(`R5: a same-user ${event} re-emission keeps the /me display name, picture and reaction set`, async () => {
        vi.stubGlobal(
          "fetch",
          vi.fn(() => meWithPicture(ME_PICTURE)),
        );
        try {
          const { deps, fireAuthChange } = makeDepsWithSession("u-me");
          const identity = createSupabaseIdentity(deps);
          await identity.load();
          await identity.loadProfile();
          const seen = vi.fn();
          identity.onChange(seen);
          fireAuthChange(
            reemitted("u-me", {
              user_metadata: TOKEN_PICTURE,
            }),
            event,
          );
          const after = identity.getSession();
          expect(after?.displayName).toBe("Real Name");
          expect(after?.reactionSet).toEqual(CUSTOM_SET);
          expect(after?.avatarUrl).toBe(ME_PICTURE);
          // Still no churn: the identity did not change.
          expect(seen).not.toHaveBeenCalled();
        } finally {
          vi.unstubAllGlobals();
        }
      });
    }

    it("R5: a different user signing in never inherits the previous user's /me name or reaction set", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(meResponse("u-me"))),
      );
      try {
        const { deps, fireAuthChange } = makeDepsWithSession("u-me");
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await identity.loadProfile();
        fireAuthChange(reemitted("u-other"), "SIGNED_IN");
        const after = identity.getSession();
        expect(after?.userId).toBe("u-other");
        expect(after?.displayName).toBe("");
        expect(after?.reactionSet).toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("R5: a guest upgrading in place (same id, no longer anonymous) starts from the bootstrap, not the guest profile", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() =>
          Promise.resolve(
            jsonResponse(200, {
              userId: "u-me",
              displayName: null,
              isAnonymous: true,
              avatarUrl: null,
              needsName: false,
              reactionSet: CUSTOM_SET,
            }),
          ),
        ),
      );
      try {
        const { deps, fireAuthChange } = makeDepsWithSession("u-me", {
          is_anonymous: true,
        });
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await identity.loadProfile();
        expect(identity.getSession()?.reactionSet).toEqual(CUSTOM_SET);
        fireAuthChange(reemitted("u-me"), "USER_UPDATED");
        const after = identity.getSession();
        expect(after?.isAnonymous).toBe(false);
        expect(after?.displayName).toBe("");
        expect(after?.reactionSet).toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("R5: signing out and back in as the same user starts from the bootstrap until /me answers again", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(meResponse("u-me"))),
      );
      try {
        const { deps, fireAuthChange } = makeDepsWithSession("u-me");
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        await identity.loadProfile();
        fireAuthChange(null, "SIGNED_OUT");
        expect(identity.getSession()).toBeNull();
        fireAuthChange(reemitted("u-me"), "SIGNED_IN");
        const after = identity.getSession();
        expect(after?.displayName).toBe("");
        expect(after?.reactionSet).toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("loadProfile reports needsName for a nameless permanent account and leaves the empty bootstrap", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          jsonResponse(200, {
            userId: "u-me",
            displayName: null,
            isAnonymous: false,
            avatarUrl: null,
            needsName: true,
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const profile = await identity.loadProfile();
        expect(profile.needsName).toBe(true);
        expect(profile.displayName).toBeNull();
        // A null /me name never overwrites the bootstrap: the session stays the empty placeholder.
        expect(identity.getSession()?.displayName).toBe("");
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("setDisplayName PATCHes and adopts the canonical value the server returns", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          jsonResponse(200, {
            userId: "u-me",
            displayName: "Ada Lovelace",
            isAnonymous: false,
            avatarUrl: null,
            needsName: false,
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setDisplayName("  Ada   Lovelace ");
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.profile.displayName).toBe("Ada Lovelace");
        expect(identity.getSession()?.displayName).toBe("Ada Lovelace");
        const call = fetchMock.mock.calls[0] as unknown as [
          string,
          RequestInit,
        ];
        expect(call[1].method).toBe("PATCH");
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("setDisplayName maps a 422 NAME_TOO_LONG to its typed reason (an inline field error, not a lockout)", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          jsonResponse(422, {
            error: "NAME_TOO_LONG",
            message: "display name is too long",
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setDisplayName("x");
        expect(result).toEqual({ ok: false, reason: "NAME_TOO_LONG" });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("setDisplayName maps a 429 to 'rate_limited' and surfaces the Retry-After (R9)", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            429,
            { error: "RATE_LIMITED", message: "slow down" },
            { "retry-after": "30" },
          ),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setDisplayName("Ada");
        expect(result).toEqual({
          ok: false,
          reason: "rate_limited",
          retryAfterMs: 30000,
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("setDisplayName maps a 5xx to 'network' so the resilient submit auto-retries (INV-11: never a sign-out)", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(jsonResponse(503, { error: "INTERNAL" })),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setDisplayName("Ada");
        expect(result).toEqual({ ok: false, reason: "network" });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    // A 401 that survives authedFetch's one refresh-and-retry is an expired sign-in, which
    // Settings names plainly (copy/settings.yaml, UNAUTHORIZED) instead of a generic retry.
    it("INV-11: setDisplayName maps a 401 past the refresh to 'unauthorized', never a sign-out", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(jsonResponse(401, { error: "UNAUTHORIZED" })),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setDisplayName("Ada");
        expect(result).toEqual({ ok: false, reason: "unauthorized" });
        expect(identity.getSession()).not.toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("INV-11: setReactionSet maps a 401 past the refresh to 'unauthorized', never a sign-out", async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(jsonResponse(401, { error: "UNAUTHORIZED" })),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        const { deps } = signedInDeps();
        const identity = createSupabaseIdentity(deps);
        await identity.load();
        const result = await identity.setReactionSet(null);
        expect(result).toEqual({ ok: false, reason: "unauthorized" });
        expect(identity.getSession()).not.toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});

// The sign-in provider rides the session so Settings can say "Signed in with Discord"
// (design/settings/UX.md, "Account"). Supabase records it in app_metadata.provider; vendor
// strings stay in the adapter and the port speaks product vocabulary.
describe("providerOf", () => {
  const withProvider = (provider: unknown): User =>
    fakeUser({ app_metadata: { provider } }) as unknown as User;

  it("maps the built-in providers to the port's names", () => {
    expect(providerOf(withProvider("discord"))).toBe("discord");
    expect(providerOf(withProvider("apple"))).toBe("apple");
    expect(providerOf(withProvider("email"))).toBe("email");
  });

  it("maps the custom OIDC identifier to hisbaan", () => {
    expect(providerOf(withProvider("custom:hisbaan"))).toBe("hisbaan");
  });

  it("is unknown when app_metadata is missing, empty, or names something else", () => {
    expect(providerOf(fakeUser() as unknown as User)).toBe("unknown");
    expect(providerOf(withProvider(undefined))).toBe("unknown");
    expect(providerOf(withProvider(""))).toBe("unknown");
    expect(providerOf(withProvider("github"))).toBe("unknown");
    expect(providerOf(withProvider(42))).toBe("unknown");
  });

  it("INV-1: matches the vendor string exactly, never case-folded by locale", () => {
    expect(providerOf(withProvider("Discord"))).toBe("unknown");
  });

  it("load carries the provider into the session", async () => {
    const { deps } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: "a",
              user: fakeUser({ app_metadata: { provider: "apple" } }),
            },
          },
        }),
    });
    const loaded = await createSupabaseIdentity(deps).load();
    expect(loaded?.provider).toBe("apple");
  });
});

// A standing session outlives an access token: a transient refresh failure never surfaces as a
// sign-out, and a token a peer context rotated is picked up by re-reading storage.
describe("INV-11 sessions outlive access tokens", () => {
  const nowSec = (): number => Math.floor(Date.now() / 1000);

  function tokenSession(
    accessToken: string,
    expiresAt: number,
    over: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      access_token: accessToken,
      expires_at: expiresAt,
      user: fakeUser(over),
    };
  }

  // A getSession that yields each session in turn and then holds the last, so a test can model
  // storage changing (a peer rotation) between the first read and the post-refresh re-read.
  function sequenceOf(
    sessions: unknown[],
  ): () => Promise<{ data: { session: unknown } }> {
    let i = 0;
    return () => {
      const session = sessions[Math.min(i, sessions.length - 1)];
      i += 1;
      return Promise.resolve({ data: { session } });
    };
  }

  it("INV-11: getAccessToken returns the new token after a near-expiry refresh", async () => {
    const { deps, calls } = makeDeps({
      getSession: () =>
        Promise.resolve({
          data: { session: tokenSession("stale", nowSec() + 5) },
        }),
      refreshSession: () =>
        Promise.resolve({
          data: { session: tokenSession("fresh", nowSec() + 3600) },
          error: null,
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBe("fresh");
    expect(calls.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("INV-11: getAccessToken returns the standing token, not null, when a near-expiry refresh fails", async () => {
    const { deps, calls } = makeDeps({
      // Storage still holds the session on the re-read, so a transient refresh failure is not a
      // sign-out and the existing token stands.
      getSession: () =>
        Promise.resolve({
          data: { session: tokenSession("existing", nowSec() + 5) },
        }),
      refreshSession: () =>
        Promise.resolve({
          data: { session: null },
          error: { message: "network down" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBe("existing");
    expect(calls.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("INV-11: getAccessToken returns a peer-rotated token surfaced by the storage re-read", async () => {
    const { deps } = makeDeps({
      // First read: our near-expiry token. The refresh loses the race and errors; the re-read
      // finds the token a peer context rotated into storage.
      getSession: sequenceOf([
        tokenSession("stale", nowSec() + 5),
        tokenSession("rotated", nowSec() + 3600),
      ]),
      refreshSession: () =>
        Promise.resolve({
          data: { session: null },
          error: { name: "AuthRefreshDiscardedError", message: "discarded" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBe("rotated");
  });

  it("INV-11: getAccessToken is null when no session exists", async () => {
    const { deps } = makeDeps({
      getSession: () => Promise.resolve({ data: { session: null } }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.getAccessToken()).toBeNull();
  });

  it("INV-11: refreshAccessToken returns the peer-rotated token when the re-read shows a newer one after a discarded refresh", async () => {
    const { deps } = makeDeps({
      // The before-snapshot reads "old"; the rotation is discarded because a peer already
      // rotated; the re-read finds the winning token the peer left in storage.
      getSession: sequenceOf([
        tokenSession("old", nowSec() + 3600),
        tokenSession("winner", nowSec() + 3600),
      ]),
      refreshSession: () =>
        Promise.resolve({
          data: { session: null },
          error: { name: "AuthRefreshDiscardedError", message: "discarded" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.refreshAccessToken()).toBe("winner");
  });

  it("INV-11: refreshAccessToken is null when the refresh fails and nothing fresher is in storage", async () => {
    const { deps } = makeDeps({
      // The stored token never changes across the before-snapshot and the re-read: the refresh
      // token is genuinely spent, a real failure rather than a discarded rotation.
      getSession: () =>
        Promise.resolve({
          data: { session: tokenSession("old", nowSec() + 3600) },
        }),
      refreshSession: () =>
        Promise.resolve({
          data: { session: null },
          error: { message: "invalid refresh token" },
        }),
    });
    const identity = createSupabaseIdentity(deps);
    expect(await identity.refreshAccessToken()).toBeNull();
  });

  it("INV-11: the signed-out breadcrumb names the vendor event on SIGNED_OUT", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { deps, fireAuthChange } = makeDeps({});
      createSupabaseIdentity(deps);
      fireAuthChange({ access_token: "a", user: fakeUser({ id: "u1" }) });
      fireAuthChange(null, "SIGNED_OUT");
      expect(info).toHaveBeenCalledWith("crossy: signed out (SIGNED_OUT)");
    } finally {
      info.mockRestore();
    }
  });
});
