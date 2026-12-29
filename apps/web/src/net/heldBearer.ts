import type { Bearer } from "./authedFetch";

/** The bearer as it is now: a page that is closing cannot wait for a token, and one signed out of has
 * none. */
export function heldBearer(bearer: Bearer): Bearer {
  let token: string | null = null;
  void bearer.getToken().then(
    (it) => (token = it),
    () => undefined,
  );
  return {
    getToken: async () => token ?? (await bearer.getToken()),
    refresh: bearer.refresh,
  };
}
