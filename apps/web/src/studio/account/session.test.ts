import { describe, expect, it, vi } from "vitest";
import { createMockIdentity } from "../../identity";
import type { MockIdentityOptions } from "../../identity/mockAdapter";
import { createDeletingAccounts } from "../../identity/deletingAccount";
import { createListeners } from "@crossy/studio-desk";
import type { Moment } from "../contracts";
import { createSessionSource } from "./session";

function kept() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}
const ada = {
  userId: "ada",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
};
function source(options: MockIdentityOptions, storage = kept()) {
  const identity = createMockIdentity(options);
  const deleting = createDeletingAccounts(null);
  const moments = createListeners<Moment>();
  const session = createSessionSource({
    identity,
    deleting,
    storage,
    moments: moments.subscribe,
  });
  const told = vi.fn();
  session.subscribe(told);
  return { identity, deleting, moments, session, told };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("who may keep puzzles in an account", () => {
  it("nobody signed in, and no guest", () => {
    for (const initialSession of [null, { ...ada, isAnonymous: true }])
      expect(source({ initialSession }).session.read()).toEqual({
        account: null,
        mayStart: false,
      });
  });

  it("an account with the feature may put new puzzles there, once that is known", async () => {
    const { session, told } = source({
      initialSession: ada,
      features: ["studio"],
    });
    expect(session.read()).toEqual({ account: "ada", mayStart: false });
    await settle();
    expect(session.read()).toEqual({ account: "ada", mayStart: true });
    expect(told).toHaveBeenCalledTimes(1);
    // Without it, an account still reads and saves what is there.
    const without = source({ initialSession: ada });
    await settle();
    expect(without.session.read()).toEqual({ account: "ada", mayStart: false });
  });

  it("an account with suggest-looks may have a look described, and no other", async () => {
    const both = ["studio", "suggest-looks"] as const;
    const { session } = source({ initialSession: ada, features: [...both] });
    expect(session.read().mayDescribe).toBeUndefined();
    await settle();
    expect(session.read().mayDescribe).toBe(true);
  });

  it("remembers the answer for a page that starts offline, for that account alone", async () => {
    const storage = kept();
    source({ initialSession: ada, features: ["studio"] }, storage);
    await settle();
    const { identity, session, moments } = source(
      { initialSession: ada },
      storage,
    );
    const load = vi.spyOn(identity, "loadProfile");
    expect(session.read().mayStart).toBe(true);
    await settle(); // and hears that it is off now
    expect(session.read().mayStart).toBe(false);
    moments.tell("online");
    expect(load).not.toHaveBeenCalled();
    const other = source({ initialSession: { ...ada, userId: "bo" } }, storage);
    expect(other.session.read().mayStart).toBe(false);
  });

  it("asks again once online when it could not be told", async () => {
    const identity = createMockIdentity({
      initialSession: ada,
      features: ["studio"],
    });
    const load = vi
      .spyOn(identity, "loadProfile")
      .mockRejectedValueOnce(new Error("offline"));
    const moments = createListeners<Moment>();
    const session = createSessionSource({
      identity,
      deleting: createDeletingAccounts(null),
      storage: null,
      moments: moments.subscribe,
    });
    await settle();
    expect(session.read().mayStart).toBe(false);
    moments.tell("online");
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(session.read().mayStart).toBe(true);
  });

  it("is told of a sign-in and a sign-out, and not of a new token", async () => {
    const { identity, session, told } = source({
      initialSession: ada,
      features: ["studio"],
    });
    await settle();
    told.mockClear();
    await identity.setDisplayName("Ada L");
    expect(told).not.toHaveBeenCalled();
    await identity.signOut();
    expect(told).toHaveBeenCalledTimes(1);
    expect(session.read().account).toBeNull();
  });

  it("nothing is sent for an account that is being deleted, from the moment it is asked for", () => {
    const { deleting, session, told } = source({ initialSession: ada });
    deleting.mark("bo");
    expect(session.read().paused).toBeUndefined();
    expect(told).not.toHaveBeenCalled();
    deleting.mark("ada");
    expect(session.read()).toMatchObject({ account: "ada", paused: true });
    expect(told).toHaveBeenCalledTimes(1);
  });
});
