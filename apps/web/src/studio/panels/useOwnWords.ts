import { useSyncExternalStore } from "react";
import type { OwnWords, OwnWordsStore } from "../contracts";

/** The words the maker excluded from every puzzle. */
export const useOwnWords = (store: OwnWordsStore): OwnWords =>
  useSyncExternalStore(store.subscribe, store.read, store.read);
