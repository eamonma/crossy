// For tests and the lab: an open puzzle in an account, with publishing and versions beside it, over
// the stand-ins for the server.
import { inviteHref } from "./inviteHref";
import { openOnline } from "../account/openOnline";
import { ME, openBrowser } from "../account/browser.test-util";
import {
  createMemoryAccount,
  type Carry,
} from "../account/memoryAccount.test-util";
import { fakeLayout, fakeServices } from "../contracts/fakes";
import type { PanelProps, StudioDocument } from "../contracts";
import { createMemoryPublishing } from "./memoryPublishing.test-util";
import { createPressStore } from "./pressStore";

export async function openPanels(
  document: StudioDocument,
  { now = Date.now, carry }: { now?: () => number; carry?: Carry } = {},
) {
  const account = createMemoryAccount(now);
  const server = createMemoryPublishing(account, now);
  const here = openBrowser(account, ME);
  const id = await here.puzzles.create(document);
  const puzzle = await here.page(id);
  while (!puzzle.store.read().editable)
    await new Promise((resolve) => setTimeout(resolve, 0));
  let keys = 0;
  let refused = false;
  /** The way there and back, until the account takes no more of this sign-in. */
  const taken: Carry = async (deliver) =>
    refused
      ? { status: "notSignedIn" }
      : carry === undefined
        ? deliver()
        : carry(deliver);
  /** Times the maker went to sign in. */
  const signIns = { count: 0 };
  const online = openOnline(
    puzzle,
    {
      publishing: server.publishing(taken),
      versions: server.versionsPort(taken),
      session: here.session,
      moments: here.moments,
      presses: createPressStore(null),
      newKey: () => `k${++keys}`,
      now,
      signIn: () => void (signIns.count += 1),
    },
    {
      saveToAccount: () => void here.puzzles.saveToAccount(id),
      inviteHref,
      roomHref: ({ gameId }) => `/game/${gameId}`,
    },
  );
  const props: PanelProps = {
    studio: puzzle.store,
    services: fakeServices({ online }),
    layout: fakeLayout,
    form: "desktop",
  };
  return {
    account,
    server,
    here,
    id,
    puzzle,
    online,
    props,
    signIns,
    refuseSignIn: () => void (refused = true),
    close(): void {
      online.close();
      puzzle.close();
      here.puzzles.close();
    },
  };
}
