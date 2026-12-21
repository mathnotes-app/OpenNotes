// Pure (storage and notification injected) so concurrent writes run under `node --test`.

export interface SettingsStore<T> {
  /** The latest settings, or null before they were loaded. */
  get(): T | null;
  /** Sets the loaded settings without writing them. */
  hydrate(value: T): void;
  /**
   * Applies `change` to the latest settings, shows the result at once and
   * then persists it. Each change reads the settings as they are when it is
   * applied, so a slow writer (such as a mirror run recording its iCloud
   * folder) cannot bring back a value the user changed meanwhile. A failed
   * write restores the previous settings, unless a newer change replaced
   * them, and rethrows.
   */
  update(change: (latest: T) => T): Promise<T>;
}

export function createSettingsStore<T>(options: {
  write: (value: T) => Promise<void>;
  notify: () => void;
}): SettingsStore<T> {
  let current: T | null = null;
  return {
    get: () => current,
    hydrate(value) {
      current = value;
    },
    async update(change) {
      if (current === null) throw new Error('Settings are not loaded');
      const previous = current;
      const next = change(previous);
      current = next;
      options.notify();
      try {
        await options.write(next);
      } catch (error) {
        if (current === next) {
          current = previous;
          options.notify();
        }
        throw error;
      }
      return next;
    },
  };
}
