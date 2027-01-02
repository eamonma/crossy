// What the dialog before an account is deleted says (vectors/settings/deleteAccount.json): what goes for everybody,
// a sentence for each part of Crossy that this account has, and that anything else goes too. Somebody without the
// Studio, Slop or crews may never have heard of them.
import type { Feature } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";

/** `features`: what GET /me named, or undefined while it has not answered. Then everything is said, since nobody is
 * told of less than is deleted. */
export function deleteAccountBody(
  features: readonly Feature[] | undefined,
): string {
  const { identity, studio, slop, games, crews, rest } =
    Copy.settings.account.deleteConfirm;
  const has = (feature: Feature): boolean =>
    features === undefined || features.includes(feature);
  return [
    identity,
    has("studio") && studio,
    has("slop") && slop,
    games,
    has("crews") && crews,
    rest,
  ]
    .filter((part) => part !== false)
    .join(" ");
}
