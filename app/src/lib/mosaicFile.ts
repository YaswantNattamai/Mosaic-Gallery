/**
 * Reads .mosaic files (zip + mosaic.json, docs/SPEC.md section 5) and plain .zip files of photos.
 * Plain zips: their folders become album folders (max 3 levels), photos get no title/tags/description.
 */
import { unzipSync } from "fflate";

import { readImageInfo, sniffMime } from "./imageInfo";

export const MAX_FOLDER_DEPTH = 3;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

export type ParsedPhoto = {
  key: string; // path inside the zip
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
  title: string;
  description: string;
  tags: string[];
  takenAt: string | null;
  folderPath: string[]; // e.g. ["Day 1", "Beach"]
};

export type ParsedAlbum = {
  name: string;
  kind: "mosaic" | "zip";
  photos: ParsedPhoto[];
  folderPaths: string[][]; // every folder, parents before children
  skipped: number; // files that weren't usable photos
};

type MosaicManifest = {
  format: string;
  version: number;
  album?: { name?: string };
  folders?: { id: string; name: string; parent_id: string | null }[];
  photos?: { file: string; folder_id: string | null; title?: string; description?: string; tags?: string[]; taken_at?: string | null; width?: number; height?: number }[];
};

export class MosaicFileError extends Error {}

export function parseAlbumFile(bytes: Uint8Array, fileName: string): ParsedAlbum {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, { filter: (f) => !f.name.endsWith("/") && !f.name.startsWith("__MACOSX/") });
  } catch {
    throw new MosaicFileError("This file isn't a .mosaic or .zip file, or it's damaged.");
  }
  const manifestBytes = entries["mosaic.json"];
  const parsed = manifestBytes ? fromManifest(entries, manifestBytes, fileName) : fromPlainZip(entries, fileName);
  if (parsed.photos.length === 0) throw new MosaicFileError("No photos found in this file.");
  return parsed;
}

const baseName = (fileName: string) => fileName.replace(/\.(mosaic|zip)$/i, "").trim() || "Imported album";

function collectFolders(photos: ParsedPhoto[]): string[][] {
  const seen = new Map<string, string[]>();
  for (const p of photos) {
    for (let i = 1; i <= p.folderPath.length; i++) {
      const path = p.folderPath.slice(0, i);
      seen.set(path.join("/"), path);
    }
  }
  return [...seen.values()].sort((a, b) => a.length - b.length || a.join("/").localeCompare(b.join("/")));
}

function fromManifest(entries: Record<string, Uint8Array>, manifestBytes: Uint8Array, fileName: string): ParsedAlbum {
  let m: MosaicManifest;
  try {
    m = JSON.parse(new TextDecoder().decode(manifestBytes));
  } catch {
    throw new MosaicFileError("This .mosaic file is damaged (its details can't be read).");
  }
  if (m.format !== "mosaic") throw new MosaicFileError("This file isn't a Mosaic album.");

  const folders = new Map((m.folders ?? []).map((f) => [f.id, f]));
  const pathOf = (id: string | null): string[] => {
    const parts: string[] = [];
    for (let f = id ? folders.get(id) : undefined; f && parts.length < 10; f = f.parent_id ? folders.get(f.parent_id) : undefined) parts.unshift(f.name);
    return parts.slice(0, MAX_FOLDER_DEPTH);
  };

  let skipped = 0;
  const photos: ParsedPhoto[] = [];
  for (const p of m.photos ?? []) {
    const data = entries[p.file];
    const info = data ? readImageInfo(data) : null;
    const mime = data ? sniffMime(data) : null;
    const width = p.width ?? info?.width;
    const height = p.height ?? info?.height;
    if (!data || !mime || !width || !height) { skipped++; continue; }
    photos.push({
      key: p.file, bytes: data, mime, width, height,
      title: p.title ?? "", description: p.description ?? "", tags: p.tags ?? [],
      takenAt: p.taken_at ?? info?.takenAt ?? null,
      folderPath: pathOf(p.folder_id),
    });
  }
  return { name: m.album?.name?.trim() || baseName(fileName), kind: "mosaic", photos, folderPaths: collectFolders(photos), skipped };
}

function fromPlainZip(entries: Record<string, Uint8Array>, fileName: string): ParsedAlbum {
  const names = Object.keys(entries).filter((n) => !n.split("/").some((part) => part.startsWith(".")));
  // A zip that wraps everything in one top folder ("Goa/...") uses that folder as the album name.
  const tops = new Set(names.map((n) => (n.includes("/") ? n.split("/")[0] : "")));
  const root = tops.size === 1 && !tops.has("") ? [...tops][0]! : null;

  let skipped = Object.keys(entries).length - names.length;
  const photos: ParsedPhoto[] = [];
  for (const name of names.sort()) {
    const data = entries[name]!;
    const info = IMAGE_EXT.test(name) || sniffMime(data) ? readImageInfo(data) : null;
    if (!info) { skipped++; continue; }
    const parts = name.split("/");
    const dirs = parts.slice(root ? 1 : 0, -1);
    photos.push({
      key: name, bytes: data, mime: info.mime, width: info.width, height: info.height,
      title: "", description: "", tags: [], takenAt: info.takenAt,
      folderPath: dirs.slice(0, MAX_FOLDER_DEPTH), // deeper folders go into the third level
    });
  }
  return { name: root ?? baseName(fileName), kind: "zip", photos, folderPaths: collectFolders(photos), skipped };
}
