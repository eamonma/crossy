/**
 * The extra hosts a provider avatar may come from (DESIGN.md §8), from the optional, comma-separated
 * `AVATAR_HOSTS`. Lowercased (ASCII only, INV-1) because the auth port compares them exactly with a
 * parsed URL's host.
 */
export function readAvatarHosts(
  env: Readonly<Record<string, string | undefined>>,
): string[] {
  return (env["AVATAR_HOSTS"] ?? "")
    .split(",")
    .map((host) => host.trim().replace(/[A-Z]/g, (c) => c.toLowerCase()))
    .filter((host) => host !== "");
}
