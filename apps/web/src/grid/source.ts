// A value that changes many times a second, read without React rendering for it: the contract of
// useSyncExternalStore. Hover, the drawn size and a stream of letters each come to a layer this way,
// so nothing round them renders again (design/studio/GRID.md section 10).
import { useSyncExternalStore } from "react";

export interface Source<T> {
  read(): T;
  subscribe(onChange: () => void): () => void;
}

export interface MutableSource<T> extends Source<T> {
  set(value: T): void;
}

export function createSource<T>(first: T): MutableSource<T> {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const onChange of listeners) onChange();
    },
  };
}

/** Render this component again when the source changes, or what `select` makes of it. */
export function useSource<T>(source: Source<T>): T;
export function useSource<T, U>(source: Source<T>, select: (value: T) => U): U;
export function useSource<T>(
  source: Source<T>,
  select: (value: T) => unknown = (value) => value,
): unknown {
  const read = () => select(source.read());
  return useSyncExternalStore(source.subscribe, read, read);
}
