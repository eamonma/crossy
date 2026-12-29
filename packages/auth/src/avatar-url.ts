// The check on a provider avatar URL (DESIGN.md §8). A user can edit their own metadata object, so
// the avatar in it is user input, and every roommate's client fetches what we store. Only a URL
// whose shape we expect is let through; the rest are refused, never repaired.

const DISCORD_CDN_HOST = "cdn.discordapp.com";

/**
 * The user avatars on Discord's CDN: `/avatars/{user}/{hash}.png` (an animated hash starts `a_`)
 * and the default `/embed/avatars/{n}.png`. The host alone is not enough, since it also serves
 * `/attachments/`, which is anything anyone uploads. No `%`, so nothing encoded passes.
 */
const DISCORD_AVATAR_PATH =
  /^\/(?:embed\/avatars\/[0-9]+|avatars\/(?:[A-Za-z0-9_-]+\/)?[A-Za-z0-9_-]+)\.(?:png|jpe?g|webp|gif)$/;

/** The path as it was written, before parsing resolves dot segments and drops newlines. */
function writtenPath(raw: string): string | undefined {
  return /^https:\/\/[^/?#\\]*([^?#]*)/i.exec(raw)?.[1];
}

/**
 * The avatar URL to store for a metadata value, or `null` when it is refused. Accepts https on the
 * default port with no credentials, on Discord's CDN (user avatar paths only) or on one of
 * `extraHosts` (exact, lowercase host names; any path). The result is rebuilt from the parsed
 * origin and path, so a query or fragment is dropped and the raw string never gets out.
 */
export function acceptAvatarUrl(
  raw: string,
  extraHosts: readonly string[],
): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (url.port !== "") return null;

  const allowed =
    url.hostname === DISCORD_CDN_HOST
      ? DISCORD_AVATAR_PATH.test(url.pathname) &&
        writtenPath(raw) === url.pathname
      : extraHosts.includes(url.hostname);
  return allowed ? `${url.origin}${url.pathname}` : null;
}
