// Authorize-URL construction and redirect capture for the extension's own Supabase
// session (DESIGN.md in this app). The shapes match what supabase-js sends, minus the
// library: GoTrue's /authorize takes the provider, the redirect target, and the PKCE
// challenge; the redirect back to identity.getRedirectURL() carries ?code= on success
// or error/error_description (query or fragment) on failure.

/** The OAuth providers the product offers, matching apps/web's SignInProvider. */
export type Provider = "discord" | "apple" | "hisbaan";

/** Every way in: a provider, or a one-time code by email (auth/email.ts), which is not OAuth. */
export type SignInMethod = Provider | "email";

/**
 * Our names to Supabase's, as apps/web's adapter has them. Hisbaan is a custom OIDC provider with an
 * id of its own; nothing past this module says "custom:".
 */
const SUPABASE_PROVIDER: Record<Provider, string> = {
  discord: "discord",
  apple: "apple",
  hisbaan: "custom:hisbaan",
};

/** The method behind the provider Supabase records on an account, or null for one we do not offer. */
export function signInMethodOf(recorded: unknown): SignInMethod | null {
  if (recorded === "email") return "email";
  const known = Object.entries(SUPABASE_PROVIDER).find(
    ([, id]) => id === recorded,
  );
  return known === undefined ? null : (known[0] as Provider);
}

export function isSignInMethod(value: unknown): value is SignInMethod {
  return (
    value === "email" ||
    (typeof value === "string" && Object.hasOwn(SUPABASE_PROVIDER, value))
  );
}

/**
 * {AUTH_BASE}/auth/v1/authorize with provider, redirect_to, and the S256 challenge.
 * code_challenge_method is lowercase "s256" to match supabase-js byte for byte.
 */
export function buildAuthorizeUrl(
  authBaseUrl: string,
  provider: Provider,
  redirectUri: string,
  codeChallenge: string,
): string {
  const params = new URLSearchParams({
    provider: SUPABASE_PROVIDER[provider],
    redirect_to: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: "s256",
  });
  return `${authBaseUrl}/auth/v1/authorize?${params.toString()}`;
}

/**
 * A failure keeps the provider's `error` and `error_description` for the worker's console
 * only (diagnostic.ts); the popup words every failure itself.
 */
export type CodeExtraction =
  | { readonly ok: true; readonly code: string }
  | {
      readonly ok: false;
      readonly error: string | null;
      readonly description: string | null;
    };

/**
 * Pull the auth code out of the captured redirect URL. GoTrue puts ?code= in the
 * query on success; errors ride error/error_description in the query or, on some
 * paths, in the fragment. Any redirect without a code is one failure: the provider's
 * prose is never shown, since the popup owns the words (docs/design/copy-catalog.md §9).
 */
export function extractCode(redirectUrl: string): CodeExtraction {
  let parsed: URL;
  try {
    parsed = new URL(redirectUrl);
  } catch {
    return { ok: false, error: "unparseableRedirect", description: null };
  }
  const query = parsed.searchParams;
  const code = query.get("code");
  if (code !== null && code !== "") return { ok: true, code };
  const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  return {
    ok: false,
    error: query.get("error") ?? fragment.get("error"),
    description:
      query.get("error_description") ?? fragment.get("error_description"),
  };
}
