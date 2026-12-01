import type { ImagePickerAsset } from "expo-image-picker";
import { useState } from "react";
import { View } from "react-native";

import { confirm } from "../lib/confirm";
import { cameraAvailable, fromCamera, fromGallery } from "../lib/pickPhotos";
import { space } from "../theme/tokens";
import { Button } from "./ui";

/** "Take photo" + "Choose photos", used by every add/upload screen (all plans). */
export function AddPhotoButtons({ onPicked, compact }: { onPicked: (assets: ImagePickerAsset[]) => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async (get: () => Promise<ImagePickerAsset[]>) => {
    setBusy(true);
    try {
      const assets = await get();
      if (assets.length) onPicked(assets);
    } catch (e) {
      await confirm("Couldn't open the camera", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: compact ? space.xs : space.sm, justifyContent: compact ? "flex-start" : "center" }}>
      {cameraAvailable && (
        <Button title="Take photo" icon="camera-outline" kind={compact ? "text" : "line"} small={compact} disabled={busy} onPress={() => run(fromCamera)} />
      )}
      <Button title={compact ? "Add more" : "Choose photos"} icon="images-outline" kind={compact ? "text" : "ink"} small={compact} disabled={busy} onPress={() => run(fromGallery)} />
    </View>
  );
}
