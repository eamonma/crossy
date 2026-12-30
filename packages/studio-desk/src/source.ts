// A value and who to tell when it changes: the shape the website's `useSyncExternalStore` reads.
import { createListeners } from "./store/listeners";

export interface Source<T> {
  read(): T;
  subscribe(onChange: () => void): () => void;
}
export interface MutableSource<T> extends Source<T> {
  set(value: T): void;
}

export function createSource<T>(first: T): MutableSource<T> {
  let value = first;
  const listeners = createListeners();
  return {
    read: () => value,
    subscribe: listeners.subscribe,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.tell();
    },
  };
}
