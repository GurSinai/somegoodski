import { useEffect, useState } from 'react';

/*
 * Files that stay in this browser (IndexedDB): a Showcase's video and uploaded photos.
 * They're too big for the account, so other devices don't get them.
 */

const DB = 'somegoodski-files';
const STORE = 'files';

let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const putFile = async (key: string, blob: Blob) => { await run('readwrite', (s) => s.put(blob, key)); changed(); };
export const getFile = (key: string) => run<Blob | undefined>('readonly', (s) => s.get(key));
export const deleteFile = async (key: string) => { await run('readwrite', (s) => s.delete(key)); changed(); };

/** A link for a stored file (or undefined while loading / when it isn't on this device). */
export function useLocalFile(key: string | null): string | undefined {
  const [url, setUrl] = useState<string>();
  const [rev, setRev] = useState(0);
  useEffect(() => { const l = () => setRev((r) => r + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  useEffect(() => {
    if (!key) { setUrl(undefined); return; }
    let live = true;
    let made: string | undefined;
    getFile(key).then((b) => { if (live) { made = b ? URL.createObjectURL(b) : undefined; setUrl(made); } }).catch(() => live && setUrl(undefined));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [key, rev]);
  return url;
}

/** "local:<id>" images are stored here under this key. */
export const localKey = (src: string) => (src.startsWith('local:') ? `img:${src.slice(6)}` : null);

/** An image from a link or from this device's stored files. */
export function useImageSrc(src: string | undefined): string | undefined {
  const key = src ? localKey(src) : null;
  const local = useLocalFile(key);
  return key ? local : src;
}
