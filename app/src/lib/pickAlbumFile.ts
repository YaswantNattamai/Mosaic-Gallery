import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { Platform } from "react-native";

import { MosaicFileError, ParsedAlbum, parseAlbumFile } from "./mosaicFile";

/**
 * Lets the user choose a .mosaic or .zip file and reads it. Returns null if they cancel.
 * Android has no MIME type for .mosaic, so the picker shows all files there and we check the content.
 * On the web this must be called from a button press (browser rule).
 */
export async function pickAlbumFile(): Promise<ParsedAlbum | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === "web" ? [".mosaic", ".zip", "application/zip"] : "*/*",
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  if (!/\.(mosaic|zip)$/i.test(asset.name)) throw new MosaicFileError("Choose a .mosaic or .zip file.");

  const bytes = Platform.OS === "web"
    ? new Uint8Array(await (asset.file ?? (await (await fetch(asset.uri)).blob())).arrayBuffer())
    : await new File(asset.uri).bytes();
  await new Promise((r) => setTimeout(r, 0)); // let the "Reading…" state render before the heavy unzip
  return parseAlbumFile(bytes, asset.name);
}
