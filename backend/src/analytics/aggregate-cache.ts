const ttlMs = 30_000;

/** Per-process cache for successful public aggregates and their pending reads. */
export class AggregateCache<T> {
  private readonly values = new Map<string, { value: T; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<T>>();

  constructor(private readonly capacity: number) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    const now = performance.now();
    const cached = this.values.get(key);
    if (cached && cached.expiresAt > now) return Promise.resolve(cached.value);
    this.values.delete(key);

    const pending = this.pending.get(key);
    if (pending) return pending;
    if (this.pending.size >= this.capacity) return load();

    const expiresAt = now + ttlMs;
    const result = Promise.resolve()
      .then(load)
      .then((value) => {
        if (expiresAt > performance.now()) {
          if (this.values.size >= this.capacity) {
            const oldest = this.values.keys().next();
            if (!oldest.done) this.values.delete(oldest.value);
          }
          this.values.set(key, { value, expiresAt });
        }
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, result);
    return result;
  }
}
