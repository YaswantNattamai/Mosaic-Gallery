import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

import { Button, Empty, Icon, IconButton, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import { askWhereToSave, ExportProgress, exportAlbum, safeName } from "../../../lib/exportMosaic";
import { formatBytes } from "../../../lib/format";
import type { Album } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { space } from "../../../theme/tokens";

export default function ExportScreen() {
  useRequireAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const [phase, setPhase] = useState<"ready" | "working" | "done">("ready");
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }));

  const start = async () => {
    if (!album.data) return;
    setError(null);
    // Web: the save dialog has to open straight from the click, before anything else is awaited.
    let handle = null;
    if (Platform.OS === "web") {
      const h = await askWhereToSave(`${safeName(album.data.name, "album")}.mosaic`);
      if (h === "cancelled") return;
      handle = h;
    }
    setPhase("working");
    try {
      await exportAlbum(album.data, handle, setProgress);
      setPhase("done");
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  const a = album.data;
  return (
    <Screen>
      <Wrap><TopBar title="Download album" subtitle={a?.name} left={<IconButton icon="close" label="Close" onPress={back} />} /></Wrap>
      <ScrollView>
        <Wrap style={{ maxWidth: 560, gap: space.lg, paddingTop: space.md, paddingBottom: 48 }}>
          {phase === "ready" && a && a.photo_count === 0 && (
            <Empty
              icon="images-outline"
              title="Nothing to download yet"
              body={a.pending_count > 0
                ? `This album's photos are still waiting for review. Downloads include approved photos only.`
                : "This album has no photos yet. Add some, then download it as a .mosaic file."}
              action={a.pending_count > 0
                ? <Button title="Review photos" kind="line" onPress={() => router.replace({ pathname: "/album/[id]/queue", params: { id } })} />
                : <Button title="Add photos" icon="add" onPress={() => router.replace({ pathname: "/album/[id]/upload", params: { id } })} />}
            />
          )}
          {phase === "ready" && a && a.photo_count > 0 && (
            <Empty
              icon="download-outline"
              title="Download as a .mosaic file"
              body={`All ${a.photo_count === 1 ? "1 photo" : `${a.photo_count} photos`} in original quality (about ${formatBytes(a.storage_used_bytes)}), with their titles, tags, descriptions and folders. The photos open on any device; the details show up in Mosaic.${a.pending_count > 0 ? ` Photos still waiting for review aren't included.` : ""}`}
              action={<Button title={Platform.OS === "web" ? "Save .mosaic file" : "Download and share"} icon="download-outline" onPress={start} />}
            />
          )}
          {phase === "working" && progress && (
            <View style={{ gap: space.sm, paddingTop: space.xl }}>
              <Txt v="bodyStrong">Preparing {a?.name}.mosaic</Txt>
              <View style={[s.bar, { backgroundColor: c.surface3 }]}>
                <View style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, height: "100%", backgroundColor: c.accent, borderRadius: 3 }} />
              </View>
              <Txt v="small" color="text2">{progress.done} of {progress.total} photos · keep this screen open</Txt>
            </View>
          )}
          {phase === "done" && (
            <Empty icon="checkmark-circle-outline" title="Download ready"
              body={Platform.OS === "web" ? "Your browser saved the .mosaic file. Open it in Mosaic's Offline section, or unzip it to see the photos." : "Saved. Keep it in Files or Drive, or send it to someone."}
              action={<Button title="Done" kind="line" onPress={back} />} />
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
