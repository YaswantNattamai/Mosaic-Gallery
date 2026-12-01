/** Offline storage on the web: this browser's IndexedDB, never uploaded. (Android: offline.ts)
 * Low-level only; album logic (create, add, merge, dedupe) lives in offlineAlbums.ts. */
import type { OfflineAlbum, OfflineBackend } from "./offlineTypes";

const DB = "mosaic-offline";
const ALBUMS = "albums";
const PHOTOS = "photos"; // key: `${albumId}/${photoId}` -> Blob

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(ALBUMS);
      req.result.createObjectStore(PHOTOS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const result = <T>(req: IDBRequest<T>) => new Promise<T>((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

/** Ask the browser not to clear our data when space runs low. Best effort, never awaited by callers. */
function persist() {
  try { void navigator.storage?.persist?.(); } catch { /* not supported */ }
}

export const backend: OfflineBackend = {
  async listAlbums() {
    const d = await db();
    return result(d.transaction(ALBUMS).objectStore(ALBUMS).getAll() as IDBRequest<OfflineAlbum[]>);
  },
  async readAlbum(id) {
    const d = await db();
    return (await result(d.transaction(ALBUMS).objectStore(ALBUMS).get(id) as IDBRequest<OfflineAlbum | undefined>)) ?? null;
  },
  async writeAlbum(album) {
    persist();
    const d = await db();
    const tx = d.transaction(ALBUMS, "readwrite");
    tx.objectStore(ALBUMS).put(album, album.id);
    await done(tx);
  },
  async putPhoto(albumId, photoId, bytes, mime) {
    const d = await db();
    const tx = d.transaction(PHOTOS, "readwrite");
    tx.objectStore(PHOTOS).put(new Blob([new Uint8Array(bytes)], { type: mime }), `${albumId}/${photoId}`);
    await done(tx);
  },
  async deletePhoto(albumId, photoId) {
    const d = await db();
    const tx = d.transaction(PHOTOS, "readwrite");
    tx.objectStore(PHOTOS).delete(`${albumId}/${photoId}`);
    await done(tx);
  },
  async deleteAlbum(id) {
    const d = await db();
    const tx = d.transaction([ALBUMS, PHOTOS], "readwrite");
    tx.objectStore(ALBUMS).delete(id);
    tx.objectStore(PHOTOS).delete(IDBKeyRange.bound(`${id}/`, `${id}/￿`));
    await done(tx);
  },
  async photoUrls(id, photoIds) {
    const d = await db();
    const store = d.transaction(PHOTOS).objectStore(PHOTOS);
    const blobs = await Promise.all(photoIds.map((pid) => result(store.get(`${id}/${pid}`) as IDBRequest<Blob | undefined>)));
    const out: Record<string, string> = {};
    photoIds.forEach((pid, i) => { if (blobs[i]) out[pid] = URL.createObjectURL(blobs[i]!); });
    return out;
  },
  release(urls) {
    Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
  },
  async photoBytes(albumId, photoId) {
    const d = await db();
    const blob = await result(d.transaction(PHOTOS).objectStore(PHOTOS).get(`${albumId}/${photoId}`) as IDBRequest<Blob | undefined>);
    if (!blob) throw new Error("Photo not found");
    return new Uint8Array(await blob.arrayBuffer());
  },
  persistNote: "Offline albums live only in this browser. Clearing your browsing data deletes them, so download a .mosaic backup of anything you want to keep.",
};
