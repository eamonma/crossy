// Asking for an email code without an identity: one request, no vendor client, nothing kept.
import { describe, expect, it, vi } from "vitest";
import { requestEmailCode } from "./emailCode";

const DEPS = {
  supabaseUrl: "https://auth.test",
  publishableKey: "pk",
  origin: "https://crossy.party",
};

function answering(status: number, body: unknown = {}) {
  return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

describe("requestEmailCode", () => {
  it("posts the address and the captcha token to /otp, linking to /auth/confirm", async () => {
    const fetchFn = answering(200);
    const sent = await requestEmailCode(
      "ada@example.com",
      { captchaToken: "cap" },
      { ...DEPS, fetchFn },
    );
    expect(sent).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(
      "https://auth.test/auth/v1/otp?redirect_to=https%3A%2F%2Fcrossy.party%2Fauth%2Fconfirm",
    );
    expect(init?.headers).toMatchObject({ apikey: "pk" });
    expect(init?.credentials).toBe("omit");
    // No code_challenge: nothing about this send waits in the website's storage.
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "ada@example.com",
      create_user: true,
      gotrue_meta_security: { captcha_token: "cap" },
    });
  });

  it("sends no captcha field when there is no token", async () => {
    const fetchFn = answering(200);
    await requestEmailCode("ada@example.com", undefined, { ...DEPS, fetchFn });
    expect(JSON.parse(String(fetchFn.mock.calls[0]![1]?.body))).toEqual({
      email: "ada@example.com",
      create_user: true,
    });
  });

  it.each([
    [429, {}, "rate_limited"],
    [400, { error_code: "over_email_send_rate_limit" }, "rate_limited"],
    [400, { error_code: "email_address_invalid" }, "invalid_code"],
    [400, { error_code: "captcha_failed" }, "unknown"],
    [500, "not json", "unknown"],
  ])("reads %i %j as %s", async (status, body, reason) => {
    const sent = await requestEmailCode("ada@example.com", undefined, {
      ...DEPS,
      fetchFn: answering(status, body),
    });
    expect(sent).toMatchObject({ ok: false, reason });
  });

  it("reads no answer as the network", async () => {
    const sent = await requestEmailCode("ada@example.com", undefined, {
      ...DEPS,
      fetchFn: () => Promise.reject(new TypeError("offline")),
    });
    expect(sent).toMatchObject({ ok: false, reason: "network" });
  });
});
