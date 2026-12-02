import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { safeName } from "./exportMosaic";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif" };

/**
 * Save one photo, in original quality, under its title.
 * Web: downloads the file. Android: opens the share sheet ("Save to device", Drive, WhatsApp…),
 * which needs no storage permission. Works for online photos (signed URL) and offline ones (file:// or blob:).
 */
export async function downloadPhoto(p: { url: string | null; title: string; content_type: string }) {
  if (!p.url) throw new Error("This photo isn't loaded yet");
  const filename = `${safeName(p.title, "photo")}.${EXT[p.content_type] ?? "jpg"}`;

  if (Platform.OS === "web") {
    const res = await fetch(p.url);
    if (!res.ok) throw new Error("Couldn't download the photo. Try again.");
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = href; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device");
  const dest = new File(Paths.cache, filename);
  if (dest.exists) dest.delete();
  if (p.url.startsWith("file:")) new File(p.url).copy(dest); // offline photo: same bytes, under a readable name
  else await File.downloadFileAsync(p.url, dest);
  await Sharing.shareAsync(dest.uri, { mimeType: p.content_type, dialogTitle: `Save ${filename}` });
}
