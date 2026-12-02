/**
 * Offline albums (plan 1): create, add photos, merge a .mosaic/.zip in, delete, rename.
 * Platform storage comes from ./offline (Android files) or ./offline.web (browser IndexedDB).
 * Duplicates are detected by SHA-256, the same rule as online albums.
 */
import * as Crypto from "expo-crypto";

import type { ParsedAlbum, ParsedPhoto } from "./mosaicFile";
import { MAX_FOLDER_DEPTH } from "./mosaicFile";
import { backend } from "./offline";
import { newId, OfflineAlbum, OfflinePhoto, OfflineSummary, summaryOf } from "./offlineTypes";

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (bytes: Uint8Array) => hex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes)));

/** A photo to add: from the photo picker, or from inside a .mosaic/.zip (same shape as ParsedPhoto). */
export type NewOfflinePhoto = Omit<ParsedPhoto, "key">;

export type AddResult = { added: number; duplicates: number };

function mergeFolderPaths(existing: string[][], more: string[][]): string[][] {
  const seen = new Map(existing.map((p) => [p.join("/").toLowerCase(), p]));
  for (const p of more) {
    for (let i = 1; i <= Math.min(p.length, MAX_FOLDER_DEPTH); i++) {
      const sub = p.slice(0, i);
      if (!seen.has(sub.join("/").toLowerCase())) seen.set(sub.join("/").toLowerCase(), sub);
    }
  }
  return [...seen.values()].sort((a, b) => a.length - b.length || a.join("/").localeCompare(b.join("/")));
}

/** Is `p` the folder `prefix` or inside it? */
const startsWith = (p: string[], prefix: string[]) => p.length >= prefix.length && prefix.every((part, i) => p[i] === part);

/** Fill in fingerprints for photos saved before they were stored (older imports). */
async function ensureHashes(album: OfflineAlbum): Promise<boolean> {
  let changed = false;
  for (const p of album.photos) {
    if (!p.sha256) {
      p.sha256 = await sha256(await backend.photoBytes(album.id, p.id));
      changed = true;
    }
  }
  return changed;
}

export const offline = {
  persistNote: backend.persistNote,

  async list(): Promise<OfflineSummary[]> {
    return (await backend.listAlbums()).map(summaryOf).sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  },
  get: (id: string) => backend.readAlbum(id),
  photoUrls: backend.photoUrls,
  release: backend.release,
  photoBytes: backend.photoBytes,
  remove: backend.deleteAlbum,

  async create(name: string, source: OfflineAlbum["source"] = "created"): Promise<string> {
    const album: OfflineAlbum = { id: newId(), name: name.trim() || "Untitled album", source, importedAt: new Date().toISOString(), folderPaths: [], photos: [] };
    await backend.writeAlbum(album);
    return album.id;
  },

  async rename(id: string, name: string) {
    const a = await backend.readAlbum(id);
    if (!a) throw new Error("Album not found");
    a.name = name.trim() || a.name;
    await backend.writeAlbum(a);
  },

  /** Adds photos, skipping ones already in the album (same file). Folder paths are created as needed. */
  async addPhotos(id: string, photos: NewOfflinePhoto[], onProgress?: (done: number) => void): Promise<AddResult> {
    const a = await backend.readAlbum(id);
    if (!a) throw new Error("Album not found");
    await ensureHashes(a);
    const known = new Set(a.photos.map((p) => p.sha256));
    let added = 0, duplicates = 0;
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i]!;
      const hash = await sha256(p.bytes);
      if (known.has(hash)) { duplicates++; onProgress?.(i + 1); continue; }
      const photoId = newId();
      await backend.putPhoto(id, photoId, p.bytes, p.mime);
      const entry: OfflinePhoto = {
        id: photoId, title: p.title, description: p.description, tags: p.tags, takenAt: p.takenAt,
        width: p.width, height: p.height, mime: p.mime, folderPath: p.folderPath.slice(0, MAX_FOLDER_DEPTH),
        sha256: hash, addedAt: new Date().toISOString(),
      };
      a.photos.push(entry);
      known.add(hash);
      added++;
      onProgress?.(i + 1);
    }
    a.folderPaths = mergeFolderPaths(a.folderPaths, photos.map((p) => p.folderPath));
    await backend.writeAlbum(a); // the album only lists photos whose bytes are already saved
    return { added, duplicates };
  },

  /** A .mosaic/.zip as a NEW offline album. */
  async saveAsNew(parsed: ParsedAlbum, onProgress?: (done: number) => void): Promise<string> {
    const id = await offline.create(parsed.name, parsed.kind);
    await offline.addPhotos(id, parsed.photos, onProgress);
    return id;
  },

  /** Merge a .mosaic/.zip INTO an existing offline album (duplicates skipped). */
  merge: (id: string, parsed: ParsedAlbum, onProgress?: (done: number) => void) => offline.addPhotos(id, parsed.photos, onProgress),

  /** New (empty) folder inside `parent` ([] = top level). Max 3 levels; names are unique per level. */
  async createFolder(albumId: string, parent: string[], name: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    const n = name.trim();
    if (!n) throw new Error("Give the folder a name");
    if (parent.length >= MAX_FOLDER_DEPTH) throw new Error(`Folders can only be ${MAX_FOLDER_DEPTH} levels deep`);
    const path = [...parent, n];
    if (a.folderPaths.some((p) => p.join("/").toLowerCase() === path.join("/").toLowerCase())) throw new Error("A folder with this name already exists here");
    a.folderPaths = mergeFolderPaths(a.folderPaths, [path]);
    await backend.writeAlbum(a);
    return path;
  },

  /** Rename the last part of `path`; subfolders and photos follow. */
  async renameFolder(albumId: string, path: string[], name: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    const n = name.trim();
    if (!n) throw new Error("Give the folder a name");
    const next = [...path.slice(0, -1), n];
    if (next.join("/") === path.join("/")) return next;
    if (a.folderPaths.some((p) => p.join("/").toLowerCase() === next.join("/").toLowerCase()) && next.join("/").toLowerCase() !== path.join("/").toLowerCase()) {
      throw new Error("A folder with this name already exists here");
    }
    const swap = (p: string[]) => (startsWith(p, path) ? [...next, ...p.slice(path.length)] : p);
    a.folderPaths = mergeFolderPaths([], a.folderPaths.map(swap));
    for (const p of a.photos) p.folderPath = swap(p.folderPath);
    await backend.writeAlbum(a);
    return next;
  },

  /** Delete a folder and its subfolders. Photos inside are kept and move up to the parent folder. */
  async deleteFolder(albumId: string, path: string[]) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    const parent = path.slice(0, -1);
    a.folderPaths = a.folderPaths.filter((p) => !startsWith(p, path));
    for (const p of a.photos) if (startsWith(p.folderPath, path)) p.folderPath = parent;
    await backend.writeAlbum(a);
  },

  /** Merge tag `source` into `target` on every photo (renames it if `target` isn't used yet). */
  async mergeTag(albumId: string, source: string, target: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    if (source === target) throw new Error("Source and target are the same tag");
    for (const p of a.photos) {
      if (!p.tags.includes(source)) continue;
      p.tags = [...new Set(p.tags.map((t) => (t === source ? target : t)))];
    }
    await backend.writeAlbum(a);
  },

  /** Take a tag off every photo. The photos stay. */
  async removeTag(albumId: string, tag: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    for (const p of a.photos) p.tags = p.tags.filter((t) => t !== tag);
    await backend.writeAlbum(a);
  },

  /** Cover: a photo from the album. */
  async setCoverPhoto(albumId: string, photoId: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    if (a.coverImageId) await backend.deletePhoto(albumId, a.coverImageId);
    a.coverPhotoId = photoId;
    delete a.coverImageId;
    await backend.writeAlbum(a);
  },

  /** Cover: an image that isn't one of the album's photos. */
  async setCoverImage(albumId: string, bytes: Uint8Array, mime: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    const old = a.coverImageId;
    a.coverImageId = `cover-${newId()}`;
    await backend.putPhoto(albumId, a.coverImageId, bytes, mime);
    delete a.coverPhotoId;
    await backend.writeAlbum(a);
    if (old) await backend.deletePhoto(albumId, old);
  },

  /** Back to the automatic cover (the newest photos). */
  async clearCover(albumId: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) return;
    if (a.coverImageId) await backend.deletePhoto(albumId, a.coverImageId);
    delete a.coverImageId;
    delete a.coverPhotoId;
    await backend.writeAlbum(a);
  },

  /** "Edit details" on one photo. */
  async updatePhoto(albumId: string, photoId: string, d: { title: string; description: string; tags: string[] }) {
    const a = await backend.readAlbum(albumId);
    const p = a?.photos.find((x) => x.id === photoId);
    if (!a || !p) throw new Error("This photo isn't in the album anymore");
    p.title = d.title.slice(0, 200);
    p.description = d.description.slice(0, 5000);
    p.tags = [...new Set(d.tags)].slice(0, 50);
    await backend.writeAlbum(a);
  },

  /** Multi-select: add and/or remove tags on several photos. Returns how many changed. */
  async bulkTags(albumId: string, photoIds: string[], add: string[], remove: string[]): Promise<number> {
    const a = await backend.readAlbum(albumId);
    if (!a) throw new Error("Album not found");
    const ids = new Set(photoIds);
    let updated = 0;
    for (const p of a.photos) {
      if (!ids.has(p.id)) continue;
      const next = [...new Set([...p.tags.filter((t) => !remove.includes(t)), ...add.filter((t) => !remove.includes(t))])];
      if (next.length > 50) throw new Error("A photo can have at most 50 tags");
      if (next.join("\n") !== p.tags.join("\n")) { p.tags = next; updated++; }
    }
    await backend.writeAlbum(a);
    return updated;
  },

  async deletePhoto(albumId: string, photoId: string) {
    const a = await backend.readAlbum(albumId);
    if (!a) return;
    a.photos = a.photos.filter((p) => p.id !== photoId);
    await backend.writeAlbum(a);
    await backend.deletePhoto(albumId, photoId);
  },
};
