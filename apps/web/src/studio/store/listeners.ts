/** The smallest observable: who to tell. */
export function createListeners<T = void>(): {
  subscribe(listener: (value: T) => void): () => void;
  tell(value: T): void;
} {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    tell(value) {
      for (const listener of [...listeners]) listener(value);
    },
  };
}
