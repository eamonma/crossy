// What Publish has to say, worked out from what is known: the errors in the puzzle, its account copy,
// and what was published. Pure.
import type {
  CannotPublish,
  Problem,
  PublishedEdition,
  PublishingState,
} from "../contracts";

export interface Now {
  readonly errors: readonly Problem[];
  /** `printOf` the puzzle on screen. */
  readonly print: string | null;
  readonly hurdle: CannotPublish | null;
}

export type PublishView =
  | { readonly stage: "unknown" }
  | { readonly stage: "notReady"; readonly errors: readonly Problem[] }
  | { readonly stage: "cannot"; readonly hurdle: CannotPublish }
  | { readonly stage: "ready" }
  | { readonly stage: "busy"; readonly step: "saving" | "sent" }
  | { readonly stage: "published"; readonly edition: PublishedEdition }
  /** Published, and not what is here now. `errors` stop the changes being published. */
  | {
      readonly stage: "changed" | "withdrawn";
      readonly edition: PublishedEdition;
      readonly errors: readonly Problem[];
    };

export function viewOf(
  { publishing, editions, print }: PublishingState,
  now: Now,
): PublishView {
  if (publishing !== null) return { stage: "busy", step: publishing };
  const { errors, hurdle } = now;
  const latest = editions?.[0];
  if (latest !== undefined) {
    if (latest.withdrawnAt !== null)
      return { stage: "withdrawn", edition: latest, errors };
    return print === null || print === now.print
      ? { stage: "published", edition: latest }
      : { stage: "changed", edition: latest, errors };
  }
  if (errors.length > 0) return { stage: "notReady", errors };
  if (hurdle !== null) return { stage: "cannot", hurdle };
  return { stage: editions === null ? "unknown" : "ready" };
}
