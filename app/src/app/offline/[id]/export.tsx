import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

import { Button, Empty, Icon, IconButton, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { askWhereToSave, ExportProgress, exportOfflineAlbum, safeName } from "../../../lib/exportMosaic";
import { offline } from "../../../lib/offlineAlbums";
import type { OfflineAlbum } from "../../../lib/offlineTypes";
import { useTheme } from "../../../theme/ThemeProvider";
import { space } from "../../../theme/tokens";

/** Download an offline album as a .mosaic file (built on this device; also the way to back it up). */
export default function ExportOfflineAlbum() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const [album, setAlbum] = useState<OfflineAlbum | null>(null);
  const [phase, setPhase] = useState<"ready" | "working" | "done">("ready");
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { offline.get(id).then(setAlbum); }, [id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/offline/[id]", params: { id } }));

  const start = async () => {
    if (!album) return;
    setError(null);
    let handle = null;
    if (Platform.OS === "web") {
      // The save dialog has to open straight from the click, before anything else is awaited.
      const h = await askWhereToSave(`${safeName(album.name, "album")}.mosaic`);
      if (h === "cancelled") return;
      handle = h;
    }
    setPhase("working");
    try {
      await exportOfflineAlbum(album, handle, setProgress);
      setPhase("done");
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  return (
    <Screen>
      <Wrap><TopBar title="Download album" subtitle={album?.name} left={<IconButton icon="close" label="Close" onPress={back} />} /></Wrap>
      <ScrollView>
        <Wrap style={{ maxWidth: 560, gap: space.lg, paddingTop: space.md, paddingBottom: 48 }}>
          {phase === "ready" && album && album.photos.length === 0 && (
            <Empty
              icon="images-outline"
              title="Nothing to download yet"
              body="This album has no photos yet. Add some, then download it as a .mosaic file."
              action={<Button title="Add photos" icon="add" onPress={() => router.replace({ pathname: "/offline/[id]/add", params: { id } })} />}
            />
          )}
          {phase === "ready" && album && album.photos.length > 0 && (
            <Empty
              icon="download-outline"
              title="Download as a .mosaic file"
              body={`All ${album.photos.length === 1 ? "1 photo" : `${album.photos.length} photos`} with their titles, tags, descriptions and folders. Keep it as a backup, or share it: anyone can open it in Mosaic.`}
              action={<Button title={Platform.OS === "web" ? "Save .mosaic file" : "Download and share"} icon="download-outline" onPress={start} />}
            />
          )}
          {phase === "working" && progress && (
            <View style={{ gap: space.sm, paddingTop: space.xl }}>
              <Txt v="bodyStrong">Preparing {album?.name}.mosaic</Txt>
              <View style={[s.bar, { backgroundColor: c.surface3 }]}>
                <View style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, height: "100%", backgroundColor: c.accent, borderRadius: 3 }} />
              </View>
              <Txt v="small" color="text2">{progress.done} of {progress.total} photos</Txt>
            </View>
          )}
          {phase === "done" && (
            <Empty icon="checkmark-circle-outline" title="Download ready" body="Keep it somewhere safe, or send it to someone." action={<Button title="Done" kind="line" onPress={back} />} />
          )}
          {error && (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Icon name="alert-circle-outline" size={18} color={c.danger} />
              <Txt v="small" color="danger" style={{ flex: 1 }}>{error}</Txt>
            </View>
          )}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({ bar: { height: 6, borderRadius: 3, overflow: "hidden" } });
