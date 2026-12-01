/** Import a .mosaic/.zip into an online album. (Export: exportMosaic.ts) */
import { api, ApiError } from "./api";
import type { ParsedAlbum, ParsedPhoto } from "./mosaicFile";
import type { Folder } from "./types";
import { uploadBytes, UploadResult } from "./upload";

// ---------- import into an online album ----------

/** Makes sure every folder path exists in the album (matching by name), returns path -> folder id. */
export async function ensureFolders(albumId: string, paths: string[][]): Promise<Map<string, string>> {
  const existing = await api<Folder[]>("GET", `/albums/${albumId}/folders`);
  const byId = new Map(existing.map((f) => [f.id, f]));
  const pathOf = (f: Folder): string[] => (f.parent_id && byId.get(f.parent_id) ? [...pathOf(byId.get(f.parent_id)!), f.name] : [f.name]);
  const ids = new Map(existing.map((f) => [pathOf(f).join("/").toLowerCase(), f.id]));

  for (const path of paths) { // parents come before children
    const key = path.join("/").toLowerCase();
    if (ids.has(key)) continue;
    const parentId = path.length > 1 ? ids.get(path.slice(0, -1).join("/").toLowerCase()) ?? null : null;
    try {
      const created = await api<Folder>("POST", `/albums/${albumId}/folders`, { body: { name: path[path.length - 1]!.slice(0, 100), parent_id: parentId } });
      ids.set(key, created.id);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e; // created meanwhile by someone else
      return ensureFolders(albumId, paths);
    }
  }
  return ids;
}

export async function importPhoto(albumId: string, p: ParsedPhoto, folders: Map<string, string>): Promise<UploadResult> {
  return uploadBytes(
    albumId,
    { bytes: new Uint8Array(p.bytes), contentType: p.mime, width: p.width, height: p.height, takenAt: p.takenAt },
    {
      title: p.title.slice(0, 200),
      description: p.description.slice(0, 5000),
      tags: p.tags.slice(0, 50),
      folder_id: p.folderPath.length ? folders.get(p.folderPath.join("/").toLowerCase()) ?? null : null,
    },
  );
}

export type ImportProgress = { done: number; added: number; pending: number; duplicates: number; failed: { name: string; message: string }[] };

export async function importIntoAlbum(albumId: string, album: ParsedAlbum, onProgress: (p: ImportProgress) => void): Promise<ImportProgress> {
  const progress: ImportProgress = { done: 0, added: 0, pending: 0, duplicates: 0, failed: [] };
  const folders = await ensureFolders(albumId, album.folderPaths);
  for (const p of album.photos) {
    const r = await importPhoto(albumId, p, folders);
    if (r.kind === "done") { if (r.photo.status === "pending") progress.pending++; else progress.added++; }
    else if (r.kind === "duplicate") progress.duplicates++;
    else {
      progress.failed.push({ name: p.title || p.key.split("/").pop()!, message: r.message });
      // Album full: no point trying the rest.
      if (/full/i.test(r.message)) { progress.done = album.photos.length; onProgress({ ...progress }); return progress; }
    }
    progress.done++;
    onProgress({ ...progress });
  }
  return progress;
}
