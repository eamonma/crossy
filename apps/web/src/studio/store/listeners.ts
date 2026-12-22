/** The smallest observable: who to tell. */
export function createListeners(): {
  subscribe(listener: () => void): () => void;
  tell(): void;
} {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    tell() {
      for (const listener of [...listeners]) listener();
    },
  };
}
