/**
 * Builds a .mosaic file ON THE USER'S DEVICE (browser or Android), so our server never zips or relays
 * photos: they come straight from storage (Cloudflare R2, free egress). Format: a zip with mosaic.json + photos/ (see mosaicFile.ts).
 */
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { Platform } from "react-native";

import { api } from "./api";
import { offline } from "./offlineAlbums";
import type { OfflineAlbum } from "./offlineTypes";
import type { Folder, Photo, PhotoPage } from "./types";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif" };

export function safeName(name: string, fallback = "untitled"): string {
  const cleaned = name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim().replace(/^\.+|\.+$/g, "").replace(/\s+/g, " ");
  return cleaned.slice(0, 80) || fallback;
}

/** Same layout as before: photos/<folder path>/<title>.<ext>, with " (2)" for clashes, plus mosaic.json. */
export function buildManifest(albumName: string, folders: Folder[], photos: Photo[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const pathOf = (f: Folder): string => (f.parent_id && byId.get(f.parent_id) ? `${pathOf(byId.get(f.parent_id)!)}/` : "") + safeName(f.name, "folder");
  const used = new Set<string>();
  const files: { file: string; photo: Photo }[] = [];
  const entries = photos.map((p) => {
    const dir = p.folder_id && byId.has(p.folder_id) ? `photos/${pathOf(byId.get(p.folder_id)!)}` : "photos";
    const base = safeName(p.title, "photo");
    const ext = EXT[p.content_type] ?? "jpg";
    let file = `${dir}/${base}.${ext}`;
    for (let n = 2; used.has(file.toLowerCase()); n++) file = `${dir}/${base} (${n}).${ext}`;
    used.add(file.toLowerCase());
    files.push({ file, photo: p });
    return {
      file, folder_id: p.folder_id && byId.has(p.folder_id) ? p.folder_id : null,
      title: p.title, description: p.description, tags: p.tags, taken_at: p.taken_at,
      width: p.width, height: p.height,
    };
  });
  const manifest = {
    format: "mosaic", version: 1,
    album: { name: albumName, exported_at: new Date().toISOString() },
    folders: folders.map((f) => ({ id: f.id, name: f.name, parent_id: f.parent_id })),
    photos: entries,
  };
  return { manifest, files };
}

async function allPhotos(albumId: string): Promise<Photo[]> {
  const out: Photo[] = [];
  for (;;) {
    const page = await api<PhotoPage>("GET", `/albums/${albumId}/photos`, { query: { sort: "taken", order: "asc", limit: 200, offset: out.length } });
    out.push(...page.items);
    if (out.length >= page.total || page.items.length === 0) return out;
  }
}

type Sink = { write(chunk: Uint8Array): Promise<void>; finish(): Promise<void>; abort(): Promise<void> };

type WebSaveHandle = { createWritable(): Promise<{ write(d: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> };

/**
 * Web only: ask where to save BEFORE any await (browsers require the click to still be "active").
 * Returns null when the browser can't stream to disk (Firefox, Safari); we then build in memory.
 */
export async function askWhereToSave(filename: string): Promise<WebSaveHandle | null | "cancelled"> {
  const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<WebSaveHandle> }).showSaveFilePicker;
  if (!picker) return null;
  try {
    return await picker({ suggestedName: filename, types: [{ description: "Mosaic album", accept: { "application/zip": [".mosaic"] } }] });
  } catch {
    return "cancelled";
  }
}

async function makeSink(filename: string, webHandle: WebSaveHandle | null): Promise<Sink> {
  if (Platform.OS === "web") {
    if (webHandle) {
      const w = await webHandle.createWritable();
      return { write: (c) => w.write(c), finish: () => w.close(), abort: () => w.abort() };
    }
    const parts: Uint8Array[] = [];
    return {
      write: async (c) => { parts.push(c); },
      finish: async () => {
        const url = URL.createObjectURL(new Blob(parts as BlobPart[], { type: "application/zip" }));
        const a = document.createElement("a");
        a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      abort: async () => { parts.length = 0; },
    };
  }
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  return {
    write: async (c) => file.writeSync(c, { append: true }),
    finish: async () => {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "application/zip", dialogTitle: `Save ${filename}` });
    },
    abort: async () => { if (file.exists) file.delete(); },
  };
}

export type ExportProgress = { done: number; total: number };

type ZipEntry = { file: string; takenAt: string | null; read: () => Promise<Uint8Array> };

/** Streams mosaic.json + photos into a zip, one photo at a time (memory stays flat). */
async function writeMosaic(filename: string, manifest: object, entries: ZipEntry[], webHandle: WebSaveHandle | null, onProgress: (p: ExportProgress) => void) {
  const sink = await makeSink(filename, webHandle);
  onProgress({ done: 0, total: entries.length });
  let chain = Promise.resolve();
  let zipError: Error | null = null;
  let finished!: () => void;
  const ended = new Promise<void>((r) => (finished = r));
  const zip = new Zip((err, chunk, final) => {
    if (err) zipError = err;
    else chain = chain.then(() => sink.write(chunk));
    if (final || err) finished();
  });
  try {
    const json = new ZipDeflate("mosaic.json", { level: 6 });
    zip.add(json);
    json.push(strToU8(JSON.stringify(manifest, null, 2)), true);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      const data = await e.read();
      const entry = new ZipPassThrough(e.file); // photos are already compressed: store them as-is
      const when = e.takenAt ? new Date(e.takenAt) : null;
      if (when && when.getFullYear() >= 1980) entry.mtime = when;
      zip.add(entry);
      entry.push(data, true);
      await chain; // write this photo out before reading the next
      if (zipError) throw zipError;
      onProgress({ done: i + 1, total: entries.length });
    }
    zip.end();
    await ended;
    await chain;
    if (zipError) throw zipError;
    await sink.finish();
  } catch (err) {
    zip.terminate();
    await sink.abort();
    throw err;
  }
}

/** Online album: photos come straight from storage (R2), never through our server. */
export async function exportAlbum(album: { id: string; name: string }, webHandle: WebSaveHandle | null, onProgress: (p: ExportProgress) => void): Promise<void> {
  const [folders, photos] = await Promise.all([api<Folder[]>("GET", `/albums/${album.id}/folders`), allPhotos(album.id)]);
  const { manifest, files } = buildManifest(album.name, folders, photos);
  const entries: ZipEntry[] = files.map(({ file, photo }) => ({
    file, takenAt: photo.taken_at,
    read: async () => {
      if (!photo.url) throw new Error("A photo is missing its download link. Try again.");
      const res = await fetch(photo.url);
      if (!res.ok) throw new Error(`Couldn't download "${photo.title || "a photo"}". Check your connection and try again.`);
      return new Uint8Array(await res.arrayBuffer());
    },
  }));
  await writeMosaic(`${safeName(album.name, "album")}.mosaic`, manifest, entries, webHandle, onProgress);
}

/** Offline album: photos are read from this phone / browser. Folder paths become synthetic folder ids. */
export async function exportOfflineAlbum(album: OfflineAlbum, webHandle: WebSaveHandle | null, onProgress: (p: ExportProgress) => void): Promise<void> {
  const folders: Folder[] = album.folderPaths.map((p) => ({ id: "f:" + p.join("/"), name: p[p.length - 1]!, parent_id: p.length > 1 ? "f:" + p.slice(0, -1).join("/") : null, depth: p.length }));
  const asPhotos: Photo[] = album.photos.map((p) => ({
    id: p.id, folder_id: p.folderPath.length ? "f:" + p.folderPath.join("/") : null, uploader_id: null, status: "approved",
    content_type: p.mime, size_bytes: 0, width: p.width, height: p.height, title: p.title, description: p.description, tags: p.tags,
    taken_at: p.takenAt, created_at: album.importedAt, updated_at: album.importedAt, url: null,
  }));
  const { manifest, files } = buildManifest(album.name, folders, asPhotos);
  const entries: ZipEntry[] = files.map(({ file, photo }) => ({ file, takenAt: photo.taken_at, read: () => offline.photoBytes(album.id, photo.id) }));
  await writeMosaic(`${safeName(album.name, "album")}.mosaic`, manifest, entries, webHandle, onProgress);
}
