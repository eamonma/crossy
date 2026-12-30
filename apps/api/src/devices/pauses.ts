// Waits in the background that a process which is stopping does not sit through.

export interface Pauses {
  /** Resolves after `ms`, or at once while `without` runs. */
  pause(ms: number): Promise<void>;
  /** End every pause there is, and have none until this is done. */
  without(finish: () => Promise<void>): Promise<void>;
}

export function createPauses(): Pauses {
  /** Ends a pause early. */
  const waiting = new Set<() => void>();
  let finishing = 0;
  return {
    pause(ms) {
      if (ms === 0 || finishing > 0) return Promise.resolve();
      return new Promise((resolve) => {
        const go = (): void => {
          clearTimeout(timer);
          waiting.delete(go);
          resolve();
        };
        const timer = setTimeout(go, ms);
        waiting.add(go);
      });
    },
    async without(finish) {
      finishing += 1;
      for (const go of [...waiting]) go();
      try {
        await finish();
      } finally {
        finishing -= 1;
      }
    },
  };
}
