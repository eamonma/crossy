// What the Studio uses of this browser: storage, tabs, locks, the clock. Made once, the first time
// the Studio opens, and handed down, so nothing below reads a global.
import type { PuzzleRepository, DeviceServices } from "./contracts";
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

export interface StudioDevice {
  repository: PuzzleRepository;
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

export function createStudioDevice(): StudioDevice {
  const channel = createTabChannel();
  const storage = allowed(() => window.localStorage);
  const now = (): number => Date.now();
  const newId = (): string => crypto.randomUUID();
  const keepStorage = navigator.storage?.persist?.bind(navigator.storage);
  return {
    repository: createDeviceRepository({
      indexedDB: allowed(() => window.indexedDB),
      now,
      newId,
      channel,
      ...(keepStorage !== undefined && { keepStorage }),
    }),
    services: {
      fill: openFill(),
      definitions: createStaticDefinitionSource(),
      publish: publishNotAvailable,
      preferences: createPreferenceStore(storage),
      ownWords: createOwnWords(storage),
      ignored: createIgnoredWarnings(storage),
    },
    channel,
    locks: allowed(() => navigator.locks),
    storage,
    unsaved: createUnsavedStore(storage),
    now,
    newId,
  };
}

let device: StudioDevice | null = null;
export const studioDevice = (): StudioDevice =>
  (device ??= createStudioDevice());
