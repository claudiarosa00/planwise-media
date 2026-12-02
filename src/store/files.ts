/**
 * Files attached to the platform (e.g. the client's briefing documents). They are kept in the
 * browser's IndexedDB, apart from the rest of the data, and referenced by id.
 */
const DB = 'planwise-files';
let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
const memory = new Map<string, Blob>();

export async function putFile(id: string, blob: Blob): Promise<boolean> {
  const d = await db();
  if (!d) { memory.set(id, blob); return true; }
  return new Promise((resolve) => {
    try {
      const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id);
      t.oncomplete = () => resolve(true); t.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

export async function getFile(id: string): Promise<Blob | null> {
  const d = await db();
  if (!d) return memory.get(id) ?? null;
  return new Promise((resolve) => {
    try {
      const r = d.transaction('files').objectStore('files').get(id);
      r.onsuccess = () => resolve((r.result as Blob) ?? null); r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function deleteFile(id: string) {
  const d = await db();
  memory.delete(id);
  try { d?.transaction('files', 'readwrite').objectStore('files').delete(id); } catch { /* ignore */ }
}
