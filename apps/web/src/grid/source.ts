// A value that changes many times a second, read without React rendering for it: the contract of
// useSyncExternalStore. Hover, the drawn size and a stream of letters each come to a layer this way,
// so nothing round them renders again (design/studio/GRID.md section 10).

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
