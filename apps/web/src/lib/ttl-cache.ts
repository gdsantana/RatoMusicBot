type TtlCacheOptions<T> = {
  maxEntries: number;
  /** Values that fail this check are returned but never stored. */
  shouldStore?: (value: T) => boolean;
  /** Entries older than this are served immediately and reloaded in the background. */
  refreshAfterMs?: number;
  ttlMs: number;
};

/** In-memory cache that shares one load between concurrent readers of the same key. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { storedAt: number; value: T }>();
  private readonly pending = new Map<string, Promise<T>>();

  constructor(private readonly options: TtlCacheOptions<T>) {}

  async get(key: string, load: () => Promise<T>, maxAgeMs = this.options.ttlMs): Promise<T> {
    const entry = this.entries.get(key);
    const age = entry ? Date.now() - entry.storedAt : Infinity;

    if (!entry || age >= Math.min(maxAgeMs, this.options.ttlMs)) {
      return this.load(key, load);
    }

    if (age >= (this.options.refreshAfterMs ?? Infinity)) {
      // A failed refresh keeps the current entry until its TTL ends.
      void this.load(key, load).catch(() => {});
    }

    return entry.value;
  }

  has(key: string): boolean {
    const entry = this.entries.get(key);
    return entry !== undefined && Date.now() - entry.storedAt < this.options.ttlMs;
  }

  /** Stores a value obtained elsewhere. */
  set(key: string, value: T): void {
    this.pending.delete(key);
    this.store(key, value);
  }

  deleteWhere(matches: (key: string) => boolean): void {
    for (const key of [...this.entries.keys(), ...this.pending.keys()]) {
      if (matches(key)) this.delete(key);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
    this.pending.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.pending.clear();
  }

  private load(key: string, load: () => Promise<T>): Promise<T> {
    const running = this.pending.get(key);
    if (running) return running;

    const current = load().then(
      (value) => {
        // delete() and clear() detach running loads, so data read before them is never stored.
        if (this.pending.get(key) === current) {
          this.pending.delete(key);
          this.store(key, value);
        }
        return value;
      },
      (error: unknown) => {
        if (this.pending.get(key) === current) this.pending.delete(key);
        throw error;
      },
    );
    this.pending.set(key, current);
    return current;
  }

  private store(key: string, value: T): void {
    this.entries.delete(key);
    if (this.options.shouldStore && !this.options.shouldStore(value)) return;

    if (this.entries.size >= this.options.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { storedAt: Date.now(), value });
  }
}
