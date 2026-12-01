import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

/**
 * Getting photos into an album, for every plan: the camera, or the gallery.
 * Web: the camera option uses the phone browser's camera; on laptops there's usually none,
 * so we only offer it on touch devices (laptops still get "Choose photos").
 */
export const cameraAvailable =
  Platform.OS !== "web" || (typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0);

/** Start of the empty-state text on add/upload screens, matching the buttons shown. */
export const addPhotosHint = cameraAvailable ? "Take a photo or choose from your gallery." : "Choose photos from your computer.";

export class PermissionError extends Error {}

export async function fromGallery(limit = 50): Promise<ImagePicker.ImagePickerAsset[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: limit, quality: 1, exif: true });
  return res.canceled ? [] : res.assets;
}

/** EXIF-style local time, e.g. "2026:12:01 14:05:09". */
const exifNow = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export async function fromCamera(): Promise<ImagePicker.ImagePickerAsset[]> {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new PermissionError(
        perm.canAskAgain
          ? "Camera access is needed to take a photo."
          : "Camera access is turned off for Mosaic. You can turn it on in your phone's Settings → Apps → Mosaic Gallery → Permissions.",
      );
    }
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: true });
  if (res.canceled) return [];
  // A photo taken just now: if the camera didn't record a date, it was taken now.
  return res.assets.map((a) => (a.exif?.DateTimeOriginal ? a : { ...a, exif: { ...(a.exif ?? {}), DateTimeOriginal: exifNow() } }));
}
