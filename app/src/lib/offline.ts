/** Offline storage on Android: <documents>/offline/<id>/album.json + photos/<photoId>. (Web: offline.web.ts)
 * Low-level only; album logic (create, add, merge, dedupe) lives in offlineAlbums.ts. */
import { Directory, File, Paths } from "expo-file-system";

import type { OfflineAlbum, OfflineBackend } from "./offlineTypes";

const root = () => {
  const dir = new Directory(Paths.document, "offline");
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};
const albumDir = (id: string) => new Directory(root(), id);
const photosDir = (id: string) => new Directory(albumDir(id), "photos");
const photoFile = (albumId: string, photoId: string) => new File(photosDir(albumId), photoId);

async function read(id: string): Promise<OfflineAlbum | null> {
  const f = new File(albumDir(id), "album.json");
  if (!f.exists) return null;
  try {
    return JSON.parse(await f.text()) as OfflineAlbum;
  } catch {
    return null;
  }
}

export const backend: OfflineBackend = {
  async listAlbums() {
    const out: OfflineAlbum[] = [];
    for (const entry of root().list()) {
      if (entry instanceof Directory) {
        const a = await read(entry.name);
        if (a) out.push(a);
      }
    }
    return out;
  },
  readAlbum: read,
  async writeAlbum(album) {
    const dir = albumDir(album.id);
    if (!dir.exists) dir.create({ intermediates: true });
    new File(dir, "album.json").writeSync(JSON.stringify(album)); // written after the photos: no half albums
  },
  async putPhoto(albumId, photoId, bytes) {
    const dir = photosDir(albumId);
    if (!dir.exists) dir.create({ intermediates: true });
    new File(dir, photoId).writeSync(bytes);
  },
  async deletePhoto(albumId, photoId) {
    const f = photoFile(albumId, photoId);
    if (f.exists) f.delete();
  },
  async deleteAlbum(id) {
    const dir = albumDir(id);
    if (dir.exists) dir.delete();
  },
  async photoUrls(id, photoIds) {
    return Object.fromEntries(photoIds.map((pid) => [pid, photoFile(id, pid).uri]));
  },
  release() {},
  async photoBytes(albumId, photoId) {
    return new Uint8Array(await photoFile(albumId, photoId).bytes());
  },
  persistNote: null,
};
