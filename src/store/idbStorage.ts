import type { PersistStorage, StorageValue } from 'zustand/middleware';

/**
 * IndexedDB storage for zustand/persist. Stores the state object as-is (structured clone,
 * no JSON) and debounces writes, so a portfolio with thousands of campaigns stays responsive.
 * Falls back to memory when IndexedDB is unavailable (private mode, sandboxed previews).
 */
const DB = 'planwise';
const STORE = 'kv';
let dbp: Promise<IDBDatabase | null> | null = null;
/** The open database, once ready: lets the last write happen synchronously when the page closes. */
let handle: IDBDatabase | null = null;
const memory = new Map<string, unknown>();

function db(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => { handle = req.result; resolve(req.result); };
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

/** Synchronous write (no await), for the moment the page is being closed or hidden. */
function putNow(key: string, value: unknown) {
  if (!handle) { void put(key, value); return; }
  try { handle.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key); } catch { void put(key, value); }
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function idbStorage<S>(): PersistStorage<S> {
  // Nothing is written before the saved data has been read: otherwise the initial (demo) state
  // could overwrite the user's data if the page is closed while it loads.
  const loaded = new Set<string>();
  const pending = new Map<string, StorageValue<S>>();
  const flush = () => { for (const [name, value] of pending) { clearTimeout(timers.get(name)); putNow(name, value); } pending.clear(); };
  // the last edits are not lost when the tab is closed or hidden within the debounce window
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  }
  return {
    getItem: async (name) => {
      const v = await get<StorageValue<S>>(name);
      loaded.add(name);
      return v;
    },
    setItem: (name, value) => {
      if (!loaded.has(name)) return;
      clearTimeout(timers.get(name));
      pending.set(name, value);
      timers.set(name, setTimeout(() => { pending.delete(name); void put(name, value); }, 600));
    },
    removeItem: async (name) => {
      const d = await db();
      memory.delete(name);
      pending.delete(name);
      try { d?.transaction(STORE, 'readwrite').objectStore(STORE).delete(name); } catch { /* ignore */ }
    },
  };
}
