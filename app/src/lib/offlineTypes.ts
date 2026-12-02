/** Offline albums (plan 1): kept only on this device (Android) or in this browser (web), never uploaded. */

export type OfflinePhoto = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  takenAt: string | null;
  width: number;
  height: number;
  mime: string;
  folderPath: string[];
  sha256?: string; // for skipping duplicates; filled in lazily for albums saved before it existed
  addedAt?: string;
};

export type OfflineAlbum = {
  id: string;
  name: string;
  source: "mosaic" | "zip" | "created";
  importedAt: string; // when the album was created or first imported
  folderPaths: string[][];
  photos: OfflinePhoto[];
  /**
   * Cover: an image saved next to the photos under coverImageId (a new id each time, so caches never show an
   * old one), else a chosen photo, else the newest photos.
   */
  coverPhotoId?: string;
  coverImageId?: string;
};

export function coverIdsOf(a: OfflineAlbum): string[] {
  if (a.coverImageId) return [a.coverImageId];
  if (a.coverPhotoId && a.photos.some((p) => p.id === a.coverPhotoId)) return [a.coverPhotoId];
  return [...a.photos].reverse().slice(0, 3).map((p) => p.id); // newest first, like online albums
}

export type OfflineSummary = { id: string; name: string; photoCount: number; importedAt: string; previewPhotoIds: string[] };

/** What each platform provides (offline.ts on Android, offline.web.ts in browsers). */
export interface OfflineBackend {
  listAlbums(): Promise<OfflineAlbum[]>;
  readAlbum(id: string): Promise<OfflineAlbum | null>;
  writeAlbum(album: OfflineAlbum): Promise<void>;
  putPhoto(albumId: string, photoId: string, bytes: Uint8Array, mime: string): Promise<void>;
  deletePhoto(albumId: string, photoId: string): Promise<void>;
  deleteAlbum(id: string): Promise<void>;
  /** Displayable URLs (file:// on Android, blob: on web). Call release() when done (web). */
  photoUrls(id: string, photoIds: string[]): Promise<Record<string, string>>;
  release(urls: Record<string, string>): void;
  photoBytes(albumId: string, photoId: string): Promise<Uint8Array>;
  /** Shown to users where storage can be wiped (web); null on Android. */
  persistNote: string | null;
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const summaryOf = (a: OfflineAlbum): OfflineSummary => ({
  id: a.id, name: a.name, photoCount: a.photos.length, importedAt: a.importedAt,
  previewPhotoIds: coverIdsOf(a),
});
