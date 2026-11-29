import type { PersistStorage, StorageValue } from 'zustand/middleware';

/**
 * IndexedDB storage for zustand/persist. Stores the state object as-is (structured clone,
 * no JSON) and debounces writes, so a portfolio with thousands of campaigns stays responsive.
 * Falls back to memory when IndexedDB is unavailable (private mode, sandboxed previews).
 */
const DB = 'planwise';
const STORE = 'kv';
let dbp: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, unknown>();

function db(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

async function get<T>(key: string): Promise<T | null> {
  const d = await db();
  if (!d) return (memory.get(key) as T) ?? null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function put(key: string, value: unknown) {
  const d = await db();
  if (!d) { memory.set(key, value); return; }
  try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key); } catch { memory.set(key, value); }
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function idbStorage<S>(): PersistStorage<S> {
  return {
    getItem: (name) => get<StorageValue<S>>(name),
    setItem: (name, value) => {
      clearTimeout(timers.get(name));
      timers.set(name, setTimeout(() => { void put(name, value); }, 600));
    },
    removeItem: async (name) => {
      const d = await db();
      memory.delete(name);
      try { d?.transaction(STORE, 'readwrite').objectStore(STORE).delete(name); } catch { /* ignore */ }
    },
  };
}
