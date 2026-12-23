// Whether a feature is on for the signed-in account (PROTOCOL.md section 12, "Features"). The API
// decides and the identity adapter adopts its answer from GET /me, so this fetches nothing. Until
// that answer it is the last one this browser had for the account. False signed out, and for a guest.
import type { Feature } from "@crossy/protocol";
import { useSyncExternalStore } from "react";
import type { Identity } from "../identity";

export function useFeature(identity: Identity, feature: Feature): boolean {
  const isOn = (): boolean => {
    const session = identity.getSession();
    return (
      session !== null &&
      !session.isAnonymous &&
      session.features?.includes(feature) === true
    );
  };
  return useSyncExternalStore(identity.onChange, isOn, isOn);
}
