// What the Studio uses of this browser: storage, tabs, locks, the clock. Made once, the first time
// the Studio opens, and handed down, so nothing below reads a global.
import { merge } from "@crossy/studio";
import type {
  DeviceRepository,
  DeviceServices,
  PuzzleRepository,
} from "./contracts";
import { deletingAccounts } from "../identity";
import type { Identity } from "../identity";
import { httpAccount } from "./account/httpAccount";
import { hearing } from "./account/hearing";
import { httpPublishing } from "./account/httpPublishing";
import { httpVersions } from "./account/httpVersions";
import type { OnlineDeps } from "./account/openOnline";
import { whoeverIsHere } from "./account/whoever";
import { createMakerPuzzles } from "./account/makerPuzzles";
import type { MakerPuzzles } from "./account/makerPuzzles";
import { pageMoments } from "../net/moments";
import { createSessionSource } from "./account/session";
import { createPressStore } from "./publishing/pressStore";
import { createDeviceRepository } from "./storage/deviceRepository";
import { createIgnoredWarnings } from "./storage/ignoredWarnings";
import { createOwnWords } from "./storage/ownWords";
import { createPreferenceStore } from "./storage/preferences";
import { createTabChannel } from "./storage/changes";
import type { TabChannel } from "./storage/changes";
import type { Locks } from "./storage/editLock";
import { createUnsavedStore } from "./storage/unsaved";
import type { UnsavedStore } from "./storage/unsaved";
import { createStaticDefinitionSource } from "./definitions";
import { openFill } from "./fill";

/** Where accounts are. Absent, in tests and labs: everything stays on this device. */
export interface StudioServer {
  identity: Identity;
  apiBase: string;
}

export interface StudioDevice {
  repository: PuzzleRepository;
  /** The same puzzles, as their account sees them. */
  account?: MakerPuzzles;
  /** Publishing and versions, for the page of an open puzzle. */
  online?: OnlineDeps;
  services: DeviceServices;
  channel: TabChannel;
  locks: Locks | null;
  storage: Storage | null;
  unsaved: UnsavedStore;
  now: () => number;
  newId: () => string;
}

/** A global the browser may refuse to hand over at all. */
function allowed<T>(read: () => T | undefined): T | null {
  try {
    return read() ?? null;
  } catch {
    return null;
  }
}

export function createStudioDevice(server?: StudioServer): StudioDevice {
  const channel = createTabChannel();
  const storage = allowed(() => window.localStorage);
  const now = (): number => Date.now();
  const newId = (): string => crypto.randomUUID();
  const keepStorage = navigator.storage?.persist?.bind(navigator.storage);
  const locks = allowed(() => navigator.locks);
  const repository = createDeviceRepository({
    indexedDB: allowed(() => window.indexedDB),
    now,
    newId,
    channel,
    ...(keepStorage !== undefined && { keepStorage }),
  });
  const online =
    server &&
    accountsAt(server, { device: repository, storage, locks, now, newId });
  return {
    repository,
    ...online,
    services: {
      fill: openFill(),
      definitions: createStaticDefinitionSource(),
      preferences: createPreferenceStore(storage),
      ownWords: createOwnWords(storage),
      ignored: createIgnoredWarnings(storage),
    },
    channel,
    locks,
    storage,
    unsaved: createUnsavedStore(storage),
    now,
    newId,
  };
}

/** What is added where there are accounts: the same puzzles, kept in one, and what can be done with
 * them there. */
function accountsAt(
  { identity, apiBase }: StudioServer,
  {
    device,
    storage,
    locks,
    now,
    newId,
  }: Pick<StudioDevice, "storage" | "locks" | "now" | "newId"> & {
    device: DeviceRepository;
  },
): Required<Pick<StudioDevice, "repository" | "account" | "online">> {
  const http = {
    apiBase,
    bearer: {
      getToken: () => identity.getAccessToken(),
      refresh: () => identity.refreshAccessToken(),
    },
    signedIn: () => identity.getSession()?.userId ?? null,
  };
  const session = createSessionSource({
    identity,
    deleting: deletingAccounts,
    storage,
    moments: pageMoments,
  });
  const account = createMakerPuzzles({
    device,
    portOf: (maker) => httpAccount(maker, http),
    merge,
    session,
    moments: pageMoments,
    locks,
    now,
  });
  return {
    repository: account,
    account,
    online: {
      ...whoeverIsHere(session, (maker) => ({
        publishing: hearing(httpPublishing(maker, http), account),
        versions: httpVersions(maker, http),
      })),
      session,
      moments: pageMoments,
      presses: createPressStore(storage),
      newKey: newId,
      now,
      // The app asks whoever is signed out to sign in, at the address they are on. What is on this
      // device stays, and is its maker's when they are back.
      signIn: () => void identity.signOut(),
    },
  };
}

let device: StudioDevice | null = null;
export const studioDevice = (server?: StudioServer): StudioDevice =>
  (device ??= createStudioDevice(server));
