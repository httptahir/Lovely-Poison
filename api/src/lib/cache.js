// Tiny in-memory TTL cache with a size cap (LRU-ish). Makes hot card fetches
// near-instant. For several server instances, swap this module for Redis —
// the interface (get / set / del / stats) is deliberately minimal.
const store = new Map();
let hits = 0;
let misses = 0;
const MAX = 2000;

export const cache = {
  get(key) {
    const item = store.get(key);
    if (!item) { misses++; return undefined; }
    if (item.exp < Date.now()) { store.delete(key); misses++; return undefined; }
    store.delete(key); store.set(key, item); // refresh recency
    hits++;
    return item.value;
  },
  set(key, value, ttlMs = 30_000) {
    if (store.size >= MAX) store.delete(store.keys().next().value);
    store.set(key, { value, exp: Date.now() + ttlMs });
  },
  del(key) { store.delete(key); },
  stats() { return { entries: store.size, hits, misses }; }
};
