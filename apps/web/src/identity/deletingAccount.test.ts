import { describe, expect, it, vi } from "vitest";
import { createDeletingAccounts } from "./deletingAccount";
import { createMockIdentity } from "./mockAdapter";

function storage() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    key: (i: number) => [...kept.keys()][i] ?? null,
    get length() {
      return kept.size;
    },
  };
}
const person = (userId: string) => ({
  userId,
  displayName: userId,
  isAnonymous: false,
  avatarUrl: null,
});

describe("an account being deleted on this device", () => {
  it("is marked by its id, for this account alone, and tells whoever listens", () => {
    const accounts = createDeletingAccounts(storage());
    const told = vi.fn();
    accounts.subscribe(told);
    accounts.mark("a");
    expect(told).toHaveBeenCalledTimes(1);
    expect(accounts.has("a")).toBe(true);
    expect(accounts.has("b")).toBe(false);
    accounts.mark("b");
    accounts.unmark("b");
    expect(accounts.has("a")).toBe(true);
    accounts.unmark("a");
    expect(accounts.has("a")).toBe(false);
    expect(told).toHaveBeenCalledTimes(4);
  });

  it("is remembered by the next page, and in a browser that keeps nothing by this one", () => {
    const kept = storage();
    createDeletingAccounts(kept).mark("a");
    expect(createDeletingAccounts(kept).has("a")).toBe(true);
    const none = createDeletingAccounts(null);
    none.mark("a");
    expect(none.has("a")).toBe(true);
  });

  it("is cleared by that account signing in afresh, and by nothing else", async () => {
    const accounts = createDeletingAccounts(storage());
    const identity = accounts.clearOnSignIn(
      createMockIdentity({
        initialSession: person("mock-account"),
        features: ["studio"],
      }),
    );
    await identity.load();
    accounts.mark("mock-account");
    accounts.mark("someone-else");
    await identity.loadProfile(); // a refresh of the session that stands
    expect(accounts.has("mock-account")).toBe(true);
    await identity.signOut();
    expect(accounts.has("mock-account")).toBe(true);
    await identity.signInWithProvider("discord");
    expect(accounts.has("mock-account")).toBe(false);
    expect(accounts.has("someone-else")).toBe(true);
  });

  it("stays up through a reload, and goes when a sign-in brings the maker back to a new page", async () => {
    const kept = storage();
    /** A page opening with this session, as the vendor restores one or completes a redirect. */
    const page = async (userId: string | null) => {
      const accounts = createDeletingAccounts(kept);
      const initialSession = userId === null ? null : person(userId);
      await accounts
        .clearOnSignIn(createMockIdentity({ initialSession }))
        .load();
      return accounts;
    };
    (await page("a")).mark("a");
    expect((await page("a")).has("a")).toBe(true);
    expect((await page(null)).has("a")).toBe(true);
    expect((await page("a")).has("a")).toBe(false);
    // Another account in between is a sign-out too.
    (await page("a")).mark("a");
    expect((await page("b")).has("a")).toBe(true);
    expect((await page("a")).has("a")).toBe(false);
  });
});
