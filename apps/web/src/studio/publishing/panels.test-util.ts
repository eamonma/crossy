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
  const online = openOnline(
    puzzle,
    {
      publishing: server.publishing(carry),
      versions: server.versionsPort(carry),
      session: here.session,
      moments: here.moments,
      presses: createPressStore(null),
      newKey: () => `k${++keys}`,
      now,
    },
    {
      saveToAccount: () => void here.puzzles.saveToAccount(id),
      signInHref: "/",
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
    close(): void {
      online.close();
      puzzle.close();
      here.puzzles.close();
    },
  };
}
