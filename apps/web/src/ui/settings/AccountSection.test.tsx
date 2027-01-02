// @vitest-environment happy-dom
// Deleting an account, and what the rest of the page may do for it from then on.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { hockeyOf } from "../../crews/floor/hockey/keeps";
import { lastSeen, saw } from "../../crews/latest/seen";
import { createMockIdentity, deletingAccounts } from "../../identity";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Settings } from "../Settings";
import { AccountSection } from "./AccountSection";
import { deleteAccountBody } from "./deleteAccountBody";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  deletingAccounts.unmark("ada");
});
const press = (label: string): Promise<void> =>
  act(async () => {
    [...document.querySelectorAll("button")]
      .filter((button) => button.textContent === label)
      .at(-1)!
      .click();
  });

/** Delete the account, with the server answering this. */
async function deleteWith(answer: () => Promise<Response>) {
  const marked: boolean[] = [];
  vi.stubGlobal("fetch", () => {
    marked.push(deletingAccounts.has("ada"));
    return answer();
  });
  await act(async () =>
    root.render(
      <AccountSection
        session={{
          userId: "ada",
          displayName: "Ada",
          isAnonymous: false,
          avatarUrl: null,
        }}
        features={[]}
        apiBase=""
        bearer={{
          getToken: () => Promise.resolve("t"),
          refresh: () => Promise.resolve(null),
        }}
        onSignOut={() => {}}
        onDeleted={() => Promise.resolve()}
      />,
    ),
  );
  await press(Copy.settings.account.delete);
  await press(Copy.settings.account.deleteConfirm.action);
  return marked;
}

describe("deleting an account", () => {
  it.each([
    ["it is deleted", () => Promise.resolve(new Response(null)), true],
    [
      "it fails, and may have partly happened",
      () => Promise.resolve(new Response(null, { status: 500 })),
      true,
    ],
    ["nobody heard", () => Promise.reject(new TypeError("offline")), true],
    [
      "it was never accepted",
      () => Promise.resolve(new Response(null, { status: 401 })),
      false,
    ],
  ])(
    "is marked before the request goes; afterwards when %s",
    async (_what, answer, after) => {
      expect(await deleteWith(answer)).toEqual([true]);
      expect(deletingAccounts.has("ada")).toBe(after);
      expect(deletingAccounts.has("bo")).toBe(false);
    },
  );

  it("leaves nothing of air hockey or of the crews it was in in this browser, once it is deleted", async () => {
    for (const [status, left] of [
      [401, true],
      [200, false],
    ] as const) {
      hockeyOf("ada").find();
      saw("ada", "c1", "2026-12-28T20:00:00.000Z");
      await deleteWith(() => Promise.resolve(new Response(null, { status })));
      expect(hockeyOf("ada").hasFound).toBe(left);
      expect(lastSeen("ada", "c1") !== null).toBe(left);
    }
  });

  it("names everything until GET /me answers here, and then what the account has; a dialog that is open keeps its words", async () => {
    let answer = (): void => {};
    const identity = createMockIdentity({
      initialSession: {
        userId: "ada",
        displayName: "Ada",
        isAnonymous: false,
        avatarUrl: null,
      },
      features: ["crews"],
    });
    const load = identity.loadProfile.bind(identity);
    const answers = new Promise<void>((resolve) => (answer = resolve));
    identity.loadProfile = () => answers.then(load);
    await act(async () =>
      root.render(
        <SidebarProvider>
          <Settings
            identity={identity}
            config={{
              supabaseUrl: "",
              supabasePublishableKey: "",
              apiBase: "",
              guestsEnabled: false,
            }}
            apiBase=""
            bearer={{
              getToken: () => Promise.resolve("t"),
              refresh: () => Promise.resolve(null),
            }}
            navigate={() => {}}
            params={new URLSearchParams()}
          />
        </SidebarProvider>,
      ),
    );
    const says = (): string | undefined =>
      document.querySelector("[role=dialog]")?.textContent;
    await press(Copy.settings.account.delete);
    expect(says()).toContain(deleteAccountBody(undefined));
    await act(async () => answer());
    expect(says()).toContain(deleteAccountBody(undefined));
    await press(Copy.settings.account.deleteConfirm.cancel);
    await press(Copy.settings.account.delete);
    expect(says()).toContain(deleteAccountBody(["crews"]));
  });
});
