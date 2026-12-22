// What the Studio uses of this browser: storage, tabs, locks, the clock. Made once, the first time
// the Studio opens, and handed down, so nothing below reads a global.
import type { PuzzleRepository, DeviceServices } from "./contracts";
import { deletingAccounts } from "../identity";
import type { Identity } from "../identity";
import { httpAccount } from "./account/httpAccount";
import { createMakerPuzzles } from "./account/makerPuzzles";
import type { MakerPuzzles } from "./account/makerPuzzles";
import { pageMoments } from "./account/moments";
import { createSessionSource } from "./account/session";
import { publishNotAvailable } from "./contracts";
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
  const account =
    server &&
    createMakerPuzzles({
      device: repository,
      portOf: (maker) =>
        httpAccount(maker, {
          apiBase: server.apiBase,
          bearer: {
            getToken: () => server.identity.getAccessToken(),
            refresh: () => server.identity.refreshAccessToken(),
          },
          signedIn: () => server.identity.getSession()?.userId ?? null,
        }),
      // Every overlap is a clash until two sets of changes can be joined.
      merge: () => ({ status: "clash" }),
      session: createSessionSource({
        identity: server.identity,
        deleting: deletingAccounts,
        storage,
        moments: pageMoments,
      }),
      moments: pageMoments,
      locks,
      now,
    });
  return {
    repository: account ?? repository,
    ...(account !== undefined && { account }),
    services: {
      fill: openFill(),
      definitions: createStaticDefinitionSource(),
      publish: publishNotAvailable,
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

let device: StudioDevice | null = null;
export const studioDevice = (server?: StudioServer): StudioDevice =>
  (device ??= createStudioDevice(server));
