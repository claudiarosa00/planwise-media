/**
 * Export folder on the user's computer (File System Access API, Chrome/Edge).
 * The chosen folder is remembered between visits (the handle is kept in IndexedDB); every
 * export is then written there, optionally inside Cliente / Campanha / Tipo sub-folders.
 * Browsers without the API (or pages embedded where it is blocked) keep normal downloads.
 */

type Perm = 'granted' | 'denied' | 'prompt';
interface DirHandle {
  name: string;
  kind: 'directory';
  queryPermission(o: { mode: 'readwrite' }): Promise<Perm>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Perm>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }> }>;
}
type Picker = (o?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<DirHandle>;

const DB = 'planwise-fs';
const KEY = 'export-folder';
const SUB_KEY = 'planwise-export-subfolders';

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => resolve(undefined);
      req.onsuccess = () => {
        try {
          const r = fn(req.result.transaction('kv', mode).objectStore('kv'));
          r.onsuccess = () => resolve(r.result as T);
          r.onerror = () => resolve(undefined);
        } catch { resolve(undefined); }
      };
    } catch { resolve(undefined); }
  });
}

let handle: DirHandle | null | undefined;
let state: FolderState = { supported: false, name: null, ready: false, subfolders: true };
const listeners = new Set<() => void>();

export interface FolderState {
  /** The browser can write to a folder on the computer. */
  supported: boolean;
  /** Name of the chosen folder (null = downloads). */
  name: string | null;
  /** Permission to write is granted for this visit. */
  ready: boolean;
  /** Organise files in Cliente / Campanha / Tipo sub-folders. */
  subfolders: boolean;
}

const picker = (): Picker | undefined => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
const set = (p: Partial<FolderState>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };

export const folderState = () => state;
export function onFolderChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Loads the remembered folder (no prompt). */
export async function initFolder() {
  let sub = true;
  try { sub = localStorage.getItem(SUB_KEY) !== '0'; } catch { /* default */ }
  const supported = !!picker() && window.isSecureContext && (() => { try { return window.self === window.top; } catch { return false; } })();
  set({ supported, subfolders: sub });
  if (!supported) return;
  handle = (await idb<DirHandle>('readonly', (s) => s.get(KEY))) ?? null;
  if (!handle) return;
  let ok = false;
  try { ok = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch { /* stale */ }
  set({ name: handle.name, ready: ok });
}

/** Opens the folder picker. Must run from a click. */
export async function chooseFolder(): Promise<boolean> {
  const p = picker();
  if (!p) return false;
  try {
    const h = await p({ id: 'planwise-exports', mode: 'readwrite' });
    handle = h;
    await idb('readwrite', (s) => s.put(h, KEY));
    set({ name: h.name, ready: true });
    return true;
  } catch { return false; }
}

/** Asks again for write permission on the remembered folder. Must run from a click. */
export async function reconnectFolder(): Promise<boolean> {
  if (!handle) return chooseFolder();
  try {
    const ok = (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
    set({ ready: ok });
    return ok;
  } catch { return false; }
}

export async function forgetFolder() {
  handle = null;
  await idb('readwrite', (s) => s.delete(KEY));
  set({ name: null, ready: false });
}

export function setSubfolders(on: boolean) {
  try { localStorage.setItem(SUB_KEY, on ? '1' : '0'); } catch { /* per-visit only */ }
  set({ subfolders: on });
}

/** Characters Windows and macOS do not accept in folder and file names. */
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Sem nome';

/**
 * Writes a file in the chosen folder. Returns the relative path written, or null when no folder
 * is in use (or permission was lost), so the caller falls back to a download.
 */
export async function writeToFolder(filename: string, blob: Blob, path: string[] = []): Promise<string | null> {
  if (!handle || !state.supported) return null;
  try {
    let perm = await handle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied' as Perm);
    if (perm !== 'granted') { set({ ready: false }); return null; }
    set({ ready: true });
    const parts = state.subfolders ? path.map(safeName) : [];
    let dir = handle;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const name = safeName(filename);
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
    return [handle.name, ...parts, name].join(' / ');
  } catch {
    return null;
  }
}
