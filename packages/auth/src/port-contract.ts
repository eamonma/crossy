// The one contract suite both `AuthPort` implementations must satisfy (SP2 claim-check
// list). Run against the in-memory fake and against the real Supabase adapter, it is the
// cohesion proof: the two assemblies (in-process key generation vs. background-refreshed
// fetch) agree on every claim check at the port boundary. Rotation, debounced refresh,
// and the zero-network property are implementation specifics tested in supabase.test.ts.
//
// There is no numbered invariant for the auth port; per SP2 these tests cite the
// identity ACL in DESIGN.md §8, tagged "auth port (DESIGN §8)" so coverage is greppable.

import { beforeEach, describe, expect, it } from "vitest";
import type { AuthPort } from "./port";
import type { MintOptions } from "./fake";

/**
 * What a contract run needs: a port to verify against and a minter that signs tokens the
 * port trusts. Both harnesses use the same fake provider as minter; they differ only in
 * which port verifies (the fake itself, or an adapter pointed at the fake's JWKS).
 */
export interface AuthPortContractHarness {
  readonly label: string;
  readonly port: AuthPort;
  readonly issuer: string;
  readonly audience: string;
  readonly clockToleranceSec: number;
  mint(opts?: MintOptions): Promise<string>;
  mintUnknownKid(opts?: MintOptions): Promise<string>;
  mintBadSignature(opts?: MintOptions): Promise<string>;
  mintHs256(opts?: MintOptions): Promise<string>;
}

/** Port config a contract test varies; both harnesses pass it to the port they verify with. */
export interface AuthPortContractConfig {
  readonly avatarHosts?: readonly string[];
}

const DISCORD = "https://cdn.discordapp.com";
const ADA_GRAVATAR =
  "https://www.gravatar.com/avatar/3e3417d7ef77d5932a6734b916515ed5?d=404";

export function runAuthPortContract(
  makeHarness: (
    config?: AuthPortContractConfig,
  ) => Promise<AuthPortContractHarness>,
): void {
  let h: AuthPortContractHarness;
  beforeEach(async () => {
    h = await makeHarness();
  });

  describe("auth port (DESIGN §8) claim-check contract", () => {
    it("verifies a valid token and maps sub -> userId (SP2 claims)", async () => {
      const token = await h.mint({
        sub: "11111111-1111-4111-8111-111111111111",
      });
      const result = await h.port.verify(token);
      expect(result).toEqual({
        ok: true,
        identity: {
          userId: "11111111-1111-4111-8111-111111111111",
          isAnonymous: false,
          displayName: null,
          avatarUrl: null,
        },
      });
    });

    it("lifts a display name from the user-metadata claim (auth port DESIGN §8)", async () => {
      // Both port assemblies must extract the name the API mirrors into users.display_name.
      const result = await h.port.verify(
        await h.mint({ userMetadata: { full_name: "Ana" } }),
      );
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ displayName: "Ana" }),
      });
    });

    it("resolves displayName to null when the token carries no metadata (auth port DESIGN §8)", async () => {
      const result = await h.port.verify(await h.mint());
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ displayName: null }),
      });
    });

    it("resolves avatarUrl from the provider metadata avatar when present (auth port DESIGN §8)", async () => {
      // The Discord avatar in metadata wins over any Gravatar derivation.
      const result = await h.port.verify(
        await h.mint({
          email: "ada@example.com",
          userMetadata: {
            avatar_url: "https://cdn.discordapp.com/avatars/u/hash.png",
          },
        }),
      );
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({
          avatarUrl: "https://cdn.discordapp.com/avatars/u/hash.png",
        }),
      });
    });

    // The metadata object is editable by the user it describes, so its avatar is input to check.
    async function avatarFor(
      harness: AuthPortContractHarness,
      opts: MintOptions,
    ): Promise<string | null> {
      const result = await harness.port.verify(await harness.mint(opts));
      // Whatever the avatar, the token still verifies.
      if (!result.ok) throw new Error(`refused the token: ${result.reason}`);
      return result.identity.avatarUrl;
    }

    it.each([
      ["a user avatar", "/avatars/80351110224678912/8342729096ea3675.png"],
      ["an animated avatar", "/avatars/80351110224678912/a_8342729096ea.gif"],
      ["a default avatar", "/embed/avatars/4.png"],
      ["a jpg", "/avatars/u/h.jpg"],
      ["a jpeg", "/avatars/u/h.jpeg"],
      ["a webp", "/avatars/u/h.webp"],
      ["a path with no user segment", "/avatars/h.png"],
    ])("accepts %s on Discord's CDN (auth port DESIGN §8)", async (_, path) => {
      const avatar_url = `${DISCORD}${path}`;
      expect(await avatarFor(h, { userMetadata: { avatar_url } })).toBe(
        avatar_url,
      );
    });

    it("returns an accepted avatar rebuilt from its origin and path (auth port DESIGN §8)", async () => {
      const avatar_url =
        "HTTPS://CDN.discordapp.com:443/avatars/u/h.png?size=128#x";
      expect(await avatarFor(h, { userMetadata: { avatar_url } })).toBe(
        `${DISCORD}/avatars/u/h.png`,
      );
    });

    it.each([
      ["an unknown host", "https://tracker.example/avatars/u/h.png"],
      ["http", "http://cdn.discordapp.com/avatars/u/h.png"],
      ["credentials", "https://a:b@cdn.discordapp.com/avatars/u/h.png"],
      ["a username alone", "https://a@cdn.discordapp.com/avatars/u/h.png"],
      ["an odd port", "https://cdn.discordapp.com:8443/avatars/u/h.png"],
      [
        "a host that only starts like Discord's",
        "https://cdn.discordapp.com.evil.example/avatars/u/h.png",
      ],
      ["a trailing-dot host", "https://cdn.discordapp.com./avatars/u/h.png"],
      ["a Discord attachment", `${DISCORD}/attachments/1/2/h.png`],
      ["an attachment nested deeper", `${DISCORD}/x/avatars/u/h.png`],
      ["an svg", `${DISCORD}/avatars/u/h.svg`],
      ["an encoded slash", `${DISCORD}/avatars/..%2fattachments%2fh.png`],
      ["an encoded backslash", `${DISCORD}/avatars/..%5cattachments%5ch.png`],
      ["dot segments out", `${DISCORD}/avatars/../attachments/1/2/h.png`],
      ["encoded dots out", `${DISCORD}/avatars/%2e%2e/attachments/1/h.png`],
      ["dot segments back in", `${DISCORD}/attachments/../avatars/u/h.png`],
      ["encoded dots back in", `${DISCORD}/attachments/%2e%2e/avatars/h.png`],
      ["a backslash path", `${DISCORD}\\avatars\\u\\h.png`],
      ["a newline in the path", `${DISCORD}/avatars/u/h\n.png`],
      ["javascript:", "javascript:alert(1)"],
      ["data:", "data:image/png;base64,AAAA"],
      ["text that is no URL", "not a url"],
      ["a Gravatar URL", ADA_GRAVATAR],
    ])(
      "refuses a metadata avatar with %s and still verifies the token (auth port DESIGN §8)",
      async (_, avatar_url) => {
        expect(await avatarFor(h, { userMetadata: { avatar_url } })).toBeNull();
      },
    );

    it("derives the Gravatar when the metadata avatar is refused (auth port DESIGN §8)", async () => {
      expect(
        await avatarFor(h, {
          email: "ada@example.com",
          userMetadata: { avatar_url: "https://tracker.example/a.png" },
        }),
      ).toBe(ADA_GRAVATAR);
    });

    it("tries the next avatar key when the first is refused (auth port DESIGN §8)", async () => {
      expect(
        await avatarFor(h, {
          email: "ada@example.com",
          userMetadata: {
            avatar_url: "https://tracker.example/a.png",
            picture: `${DISCORD}/avatars/u/h.png`,
          },
        }),
      ).toBe(`${DISCORD}/avatars/u/h.png`);
    });

    it("accepts a configured extra host, exactly and over https only (auth port DESIGN §8: config, not a literal)", async () => {
      const extra = await makeHarness({ avatarHosts: ["pictures.example"] });
      const avatar = (picture: string) =>
        avatarFor(extra, { userMetadata: { picture } });
      expect(await avatar("https://pictures.example/people/ada?v=2")).toBe(
        "https://pictures.example/people/ada",
      );
      expect(await avatar("https://a.pictures.example/ada")).toBeNull();
      expect(await avatar("http://pictures.example/ada")).toBeNull();
      // The built-in host stays allowed beside it.
      expect(await avatar(`${DISCORD}/avatars/u/h.png`)).toBe(
        `${DISCORD}/avatars/u/h.png`,
      );
    });

    it("keeps Discord's path rule when its host is also configured (auth port DESIGN §8)", async () => {
      const extra = await makeHarness({ avatarHosts: ["cdn.discordapp.com"] });
      expect(
        await avatarFor(extra, {
          userMetadata: { avatar_url: `${DISCORD}/attachments/1/2/h.png` },
        }),
      ).toBeNull();
    });

    it("derives a Gravatar avatarUrl from the email when the provider gives no avatar (auth port DESIGN §8)", async () => {
      // Casing and surrounding space are normalized before hashing (Gravatar spec, INV-1 ASCII).
      const result = await h.port.verify(
        await h.mint({ email: "  Ada@Example.com  " }),
      );
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({
          avatarUrl:
            "https://www.gravatar.com/avatar/3e3417d7ef77d5932a6734b916515ed5?d=404",
        }),
      });
    });

    it("resolves avatarUrl to null with no provider avatar and no email (auth port DESIGN §8)", async () => {
      const result = await h.port.verify(await h.mint());
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ avatarUrl: null }),
      });
    });

    it("never exposes the email on the identity, only the derived avatarUrl (INV-6 spirit)", async () => {
      const result = await h.port.verify(
        await h.mint({ email: "secret@example.com" }),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        // The identity carries the resolved URL and the email appears in no field of it.
        expect(JSON.stringify(result.identity)).not.toContain(
          "secret@example.com",
        );
        expect(result.identity.avatarUrl).toMatch(
          /^https:\/\/www\.gravatar\.com\/avatar\/[0-9a-f]{32}\?d=404$/,
        );
        expect("email" in result.identity).toBe(false);
      }
    });

    it("passes is_anonymous: true through unchanged (SP2, SP1)", async () => {
      const result = await h.port.verify(await h.mint({ isAnonymous: true }));
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ isAnonymous: true }),
      });
    });

    it("passes is_anonymous: false through unchanged (SP2)", async () => {
      const result = await h.port.verify(await h.mint({ isAnonymous: false }));
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ isAnonymous: false }),
      });
    });

    it("defaults isAnonymous to false when the claim is absent (SP2)", async () => {
      const result = await h.port.verify(
        await h.mint({ omitAnonymousClaim: true }),
      );
      expect(result).toEqual({
        ok: true,
        identity: expect.objectContaining({ isAnonymous: false }),
      });
    });

    it("rejects an expired token beyond the skew window (SP2)", async () => {
      const result = await h.port.verify(
        await h.mint({ expSecondsFromNow: -3600 }),
      );
      expect(result).toEqual({ ok: false, reason: "expired" });
    });

    it("accepts a token expired within the clock-skew tolerance (SP2 skew boundary)", async () => {
      const withinSkew = -(h.clockToleranceSec - 1);
      const result = await h.port.verify(
        await h.mint({ expSecondsFromNow: withinSkew }),
      );
      expect(result.ok).toBe(true);
    });

    it("rejects a token expired exactly at the skew edge (SP2: boundary is exclusive)", async () => {
      // jose's check is `exp <= now - tolerance` -> expired, so the last accepted
      // instant is one second inside the window, not on the edge.
      const result = await h.port.verify(
        await h.mint({ expSecondsFromNow: -h.clockToleranceSec }),
      );
      expect(result).toEqual({ ok: false, reason: "expired" });
    });

    it("rejects a token expired just past the skew boundary (SP2)", async () => {
      const result = await h.port.verify(
        await h.mint({ expSecondsFromNow: -(h.clockToleranceSec + 1) }),
      );
      expect(result).toEqual({ ok: false, reason: "expired" });
    });

    it("rejects a mismatched issuer (SP2 exact iss)", async () => {
      const result = await h.port.verify(
        await h.mint({ issuer: "https://evil.example/auth/v1" }),
      );
      expect(result).toEqual({ ok: false, reason: "wrong-issuer" });
    });

    it("rejects a mismatched audience (SP2 aud === authenticated)", async () => {
      const result = await h.port.verify(await h.mint({ audience: "anon" }));
      expect(result).toEqual({ ok: false, reason: "wrong-audience" });
    });

    it("rejects a tampered/foreign signature (SP2)", async () => {
      const result = await h.port.verify(await h.mintBadSignature());
      expect(result).toEqual({ ok: false, reason: "bad-signature" });
    });

    it("refuses an HS256 token, closing alg-confusion (SP2 asymmetric-only allowlist)", async () => {
      const result = await h.port.verify(await h.mintHs256());
      expect(result).toEqual({ ok: false, reason: "bad-signature" });
    });

    it("fails closed on an unknown kid (SP2)", async () => {
      const result = await h.port.verify(await h.mintUnknownKid());
      expect(result).toEqual({ ok: false, reason: "unknown-key" });
    });

    it("rejects a structurally malformed token (SP2)", async () => {
      for (const junk of ["", "garbage", "a.b", "a.b.c"]) {
        const result = await h.port.verify(junk);
        expect(result).toEqual({ ok: false, reason: "malformed" });
      }
    });
  });
}
