// Publishing: turning a puzzle into one people can solve. There is no service behind it yet, and
// the version in use says exactly that. Nothing is sent.
import type { StudioDocument } from "./document";
import type { Problem } from "./views";

export type PublishResult =
  | { readonly status: "notAvailable" }
  | { readonly status: "refused"; readonly problems: readonly Problem[] }
  | { readonly status: "published"; readonly puzzleId: string };

export interface PublishPort {
  publish(document: StudioDocument): Promise<PublishResult>;
}

export const publishNotAvailable: PublishPort = {
  publish: () => Promise.resolve({ status: "notAvailable" }),
};
