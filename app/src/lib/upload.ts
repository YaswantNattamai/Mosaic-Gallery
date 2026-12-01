import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { FileSystemUploadType, uploadAsync } from "expo-file-system/legacy";
import type { ImagePickerAsset } from "expo-image-picker";
import { Platform } from "react-native";

import { api, ApiError } from "./api";
import type { Photo } from "./types";

const EXT_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", gif: "image/gif" };

export function mimeOf(a: ImagePickerAsset): string {
  if (a.mimeType) return a.mimeType;
  const ext = (a.fileName ?? a.uri).split(".").pop()?.toLowerCase() ?? "";
  return EXT_TYPES[ext] ?? "image/jpeg";
}

/** EXIF "2026:11:02 09:10:00" (camera local time) -> ISO string. */
export function takenAt(a: ImagePickerAsset): string | null {
  const raw = (a.exif?.DateTimeOriginal ?? a.exif?.DateTime) as string | undefined;
  const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

async function readBytes(a: ImagePickerAsset): Promise<Uint8Array<ArrayBuffer>> {
  if (Platform.OS === "web") {
    const blob = a.file ?? (await (await fetch(a.uri)).blob());
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(await new File(a.uri).bytes()); // copy into a plain ArrayBuffer for digest()
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export type UploadMeta = { title: string; description: string; tags: string[]; folder_id: string | null };
export type UploadResult = { kind: "done"; photo: Photo } | { kind: "duplicate" } | { kind: "error"; message: string };

/** A photo ready to upload, from the photo picker or from inside a .mosaic/.zip file. */
export type UploadSource = {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  width: number;
  height: number;
  takenAt: string | null;
  fileUri?: string; // Android: an existing file to stream from; otherwise the bytes are written to a temp file
};

/** 1) ask the API for a slot, 2) PUT the bytes straight to storage, 3) confirm. */
export async function uploadBytes(albumId: string, src: UploadSource, meta: UploadMeta): Promise<UploadResult> {
  let tempFile: File | null = null;
  try {
    const sha256 = hex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, src.bytes));
    const ticket = await api<{ photo: Photo; upload_url: string; upload_headers: Record<string, string> }>(
      "POST", `/albums/${albumId}/photos`,
      { body: { ...meta, content_type: src.contentType, size_bytes: src.bytes.byteLength, sha256, width: src.width, height: src.height, taken_at: src.takenAt } },
    );

    if (Platform.OS === "web") {
      const res = await fetch(ticket.upload_url, { method: "PUT", headers: ticket.upload_headers, body: new Blob([src.bytes], { type: src.contentType }) });
      if (!res.ok) throw new Error("Upload failed. Try again.");
    } else {
      let uri = src.fileUri;
      if (!uri) {
        tempFile = new File(Paths.cache, `upload-${ticket.photo.id}`);
        tempFile.writeSync(src.bytes); // must finish before the upload reads the file
        uri = tempFile.uri;
      }
      const res = await uploadAsync(ticket.upload_url, uri, { httpMethod: "PUT", uploadType: FileSystemUploadType.BINARY_CONTENT, headers: ticket.upload_headers });
      if (res.status < 200 || res.status >= 300) throw new Error("Upload failed. Try again.");
    }

    const photo = await api<Photo>("POST", `/albums/${albumId}/photos/${ticket.photo.id}/complete`);
    return { kind: "done", photo };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return { kind: "duplicate" };
    return { kind: "error", message: (e as Error).message };
  } finally {
    try { tempFile?.delete(); } catch { /* already gone */ }
  }
}

/** Bytes and details of a photo chosen in the system photo picker (used for offline albums too). */
export async function pickedPhoto(a: ImagePickerAsset) {
  return { bytes: await readBytes(a), mime: mimeOf(a), width: a.width, height: a.height, takenAt: takenAt(a) };
}

/** A photo chosen in the system photo picker. */
export async function uploadOne(albumId: string, a: ImagePickerAsset, meta: UploadMeta): Promise<UploadResult> {
  try {
    const bytes = await readBytes(a);
    return uploadBytes(albumId, { bytes, contentType: mimeOf(a), width: a.width, height: a.height, takenAt: takenAt(a), fileUri: Platform.OS === "web" ? undefined : a.uri }, meta);
  } catch (e) {
    return { kind: "error", message: (e as Error).message };
  }
}

/** Mirrors backend/app/tags.py so chips show what will actually be saved. */
export function normalizeTag(raw: string): string {
  return raw.normalize("NFKC").toLowerCase().replace(/[\s_\-]+/g, " ").trim().slice(0, 60);
}
