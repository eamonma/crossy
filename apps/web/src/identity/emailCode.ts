// Asking for an email code with no identity behind it: the page the browser extension opens
// (extensionEmail/) sends the email and must not open, make or change the website's session. So this
// is one request, not a second vendor client: there is nothing here that could store a session, and
// no PKCE challenge, whose verifier would wait in this site's storage. The adapter reads its own
// failures through the same classifier.
import type {
  EmailOtpReason,
  EmailOtpSendOptions,
  EmailOtpSendResult,
} from "./types";

export interface EmailCodeDeps {
  readonly supabaseUrl: string;
  readonly publishableKey: string;
  /** This site, whose /auth/confirm the email's link opens. */
  readonly origin: string;
  readonly fetchFn?: typeof fetch;
}

/** What a refusal says of itself: the vendor's AuthError, or the same facts off a response. */
interface EmailAuthError {
  readonly code?: string | undefined;
  readonly status?: number | undefined;
  readonly message: string;
}

/** Email a one-time code, making the account when there is none, as the website's own send does. */
export async function requestEmailCode(
  email: string,
  options: EmailOtpSendOptions | undefined,
  deps: EmailCodeDeps,
): Promise<EmailOtpSendResult> {
  const redirect = encodeURIComponent(`${deps.origin}/auth/confirm`);
  const captchaToken = options?.captchaToken;
  let response: Response;
  try {
    response = await (deps.fetchFn ?? fetch)(
      `${deps.supabaseUrl}/auth/v1/otp?redirect_to=${redirect}`,
      {
        method: "POST",
        credentials: "omit",
        headers: {
          apikey: deps.publishableKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email,
          create_user: true,
          ...(captchaToken !== undefined
            ? { gotrue_meta_security: { captcha_token: captchaToken } }
            : {}),
        }),
      },
    );
  } catch {
    return { ok: false, reason: "network", message: "" };
  }
  if (response.ok) return { ok: true };
  const body = (await response.json().catch(() => null)) as {
    error_code?: unknown;
    msg?: unknown;
  } | null;
  const message = typeof body?.msg === "string" ? body.msg : "";
  const code =
    typeof body?.error_code === "string" ? body.error_code : undefined;
  return {
    ok: false,
    reason: emailOtpReasonOf({ code, status: response.status, message }),
    message,
  };
}

/**
 * Classify a refused email-auth call into the port's reason enum. Keyed on the stable `code` first
 * (over_*_rate_limit, otp_expired and its kin, otp_disabled / invalid_credentials for a bad code),
 * then the HTTP status (429 is a throttle), then a message probe as the last resort, with "network"
 * for an error the vendor raised with no HTTP status (it never reached the server). Everything else
 * is "unknown", so the union stays closed and a caller always has a sentence to show.
 */
export function emailOtpReasonOf(error: EmailAuthError): EmailOtpReason {
  const code = typeof error.code === "string" ? error.code : "";
  if (code.includes("rate_limit")) return "rate_limited";
  if (code === "otp_expired" || code.includes("expired")) return "expired";
  if (
    code === "otp_disabled" ||
    code === "invalid_credentials" ||
    code === "email_address_invalid"
  ) {
    return "invalid_code";
  }
  if (error.status === 429) return "rate_limited";
  const message = error.message.toLowerCase();
  if (message.includes("expired")) return "expired";
  if (message.includes("rate limit") || message.includes("rate-limit")) {
    return "rate_limited";
  }
  if (message.includes("invalid") || message.includes("token")) {
    return "invalid_code";
  }
  // A vendor error with no HTTP status never reached the server: a transport failure.
  if (error.status === undefined) return "network";
  return "unknown";
}
