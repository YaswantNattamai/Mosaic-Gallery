import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";

/**
 * Smaller copies of photos, made on the device (never on our server: no image processing costs).
 * - Grid thumbnails: 600 px wide is sharp on the widest grid tiles on high-density phone screens,
 *   and is typically 50-150 KB instead of several MB.
 * - Uploaded album covers are shrunk to 1600 px wide.
 * Returns null when the image can't be decoded here (e.g. HEIC in some browsers): callers then
 * just upload without it, and the app falls back to the original.
 */
export type Resized = { bytes: Uint8Array<ArrayBuffer>; uri: string };

export async function resizeImage(
  src: { bytes: Uint8Array; contentType: string; width: number; fileUri?: string },
  maxWidth: number,
  quality: number,
): Promise<Resized | null> {
  let tempUri: string | null = null;
  let objectUrl: string | null = null;
  try {
    let uri = src.fileUri;
    if (!uri) {
      if (Platform.OS === "web") {
        objectUrl = URL.createObjectURL(new Blob([src.bytes as BlobPart], { type: src.contentType }));
        uri = objectUrl;
      } else {
        const f = new File(Paths.cache, `resize-src-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        f.writeSync(src.bytes);
        uri = tempUri = f.uri;
      }
    }
    const ctx = ImageManipulator.manipulate(uri);
    if (src.width > maxWidth) ctx.resize({ width: maxWidth });
    const image = await ctx.renderAsync();
    const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: quality });
    const bytes = Platform.OS === "web"
      ? new Uint8Array(await (await fetch(out.uri)).arrayBuffer())
      : new Uint8Array(await new File(out.uri).bytes());
    return { bytes, uri: out.uri };
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (tempUri) try { new File(tempUri).delete(); } catch { /* already gone */ }
  }
}

export const makeThumbnail = (src: Parameters<typeof resizeImage>[0]) => resizeImage(src, 600, 0.7);
export const shrinkCover = (src: Parameters<typeof resizeImage>[0]) => resizeImage(src, 1600, 0.85);
