// Developer diagnostics, console only. The UI says a catalog sentence for each failure
// (docs/design/copy-catalog.md §8); this keeps what actually failed (a code, a status, the
// provider's or server's text) where a developer can see it. Never the DOM, never a message
// to a page. In a content script the console is the publisher's, so one terse prefixed line,
// on failure only.
//
// Every value is scrubbed: a URL keeps its origin and path (a query or fragment can carry a
// code or token), and a bearer header, a JWT, an opaque token-like run and an email address are
// replaced. A detail whose name says it holds a credential or an address is dropped whole.

export type DiagnosticDetail = Readonly<
  Record<string, string | number | null | undefined>
>;

const PREFIX = "[Crossy]";
const MAX_VALUE = 160;

const SECRET_NAME = /token|authorization|cookie|email|password|secret|apikey/i;
const URL_TEXT = /\bhttps?:\/\/[^\s"'<>]+/gi;
const BEARER = /\bbearer\s+\S+/gi;
const JWT = /\beyJ[\w-]*\.[\w-]*\.[\w-]*/g;
const EMAIL = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/g;
const OPAQUE = /[A-Za-z0-9_\-+/=]{32,}/g;

function originAndPath(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "[url]";
  }
}

function scrub(value: string): string {
  const clean = value
    .replace(URL_TEXT, originAndPath)
    .replace(BEARER, "[redacted]")
    .replace(JWT, "[redacted]")
    .replace(EMAIL, "[email]")
    .replace(OPAQUE, "[redacted]");
  return clean.length > MAX_VALUE ? `${clean.slice(0, MAX_VALUE)}…` : clean;
}

/** One line: the prefix, where it failed, then each non-empty detail as name=value. */
export function formatDiagnostic(
  where: string,
  detail: DiagnosticDetail,
): string {
  const parts = Object.entries(detail)
    .filter(
      ([name, value]) =>
        value !== undefined &&
        value !== null &&
        value !== "" &&
        !SECRET_NAME.test(name),
    )
    .map(
      ([name, value]) =>
        `${name}=${typeof value === "number" ? value : scrub(String(value))}`,
    );
  return [`${PREFIX} ${where}:`, ...parts].join(" ");
}

/** Write the line to the console as a warning. Never to the page. */
export function warnDiagnostic(where: string, detail: DiagnosticDetail): void {
  console.warn(formatDiagnostic(where, detail));
}
