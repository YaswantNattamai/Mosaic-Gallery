import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddPhotoButtons } from "../../../components/AddPhotoButtons";
import { TagField } from "../../../components/TagField";
import { Field } from "../../../components/Field";
import { Button, Chip, Empty, Icon, IconButton, Label, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import type { Album, Folder, TagCount } from "../../../lib/types";
import { addPhotosHint } from "../../../lib/pickPhotos";
import { uploadOne } from "../../../lib/upload";
import { useTheme } from "../../../theme/ThemeProvider";
import { font, radius, space } from "../../../theme/tokens";

const MAX_BYTES = 25 * 1024 * 1024;
type Item = { asset: ImagePicker.ImagePickerAsset; title: string; state: "waiting" | "uploading" | "done" | "pending" | "duplicate" | "error"; message?: string };

export default function Upload() {
  useRequireAuth();
  const { id, folder } = useLocalSearchParams<{ id: string; folder?: string }>();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const folders = useQuery({ queryKey: ["folders", id], queryFn: () => api<Folder[]>("GET", `/albums/${id}/folders`) });
  const albumTags = useQuery({ queryKey: ["tags", id], queryFn: () => api<TagCount[]>("GET", `/albums/${id}/tags`, { query: { limit: 500 } }) });

  const [items, setItems] = useState<Item[]>([]);
  const [folderId, setFolderId] = useState<string | null>(folder || null);
  const [tags, setTags] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [running, setRunning] = useState(false);
  const finished = items.length > 0 && items.every((i) => i.state !== "waiting" && i.state !== "uploading");

  /** Photos from the camera or the gallery (AddPhotoButtons). */
  const add = (assets: ImagePicker.ImagePickerAsset[]) =>
    setItems((prev) => [
      ...prev,
      ...assets.map((asset): Item =>
        asset.fileSize && asset.fileSize > MAX_BYTES
          ? { asset, title: "", state: "error", message: "Larger than 25 MB" }
          : { asset, title: "", state: "waiting" }),
    ]);


  const start = async () => {
    setRunning(true);
    const meta = { description: description.trim(), tags, folder_id: folderId };
    for (let i = 0; i < items.length; i++) {
      if (items[i]!.state !== "waiting") continue;
      setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: "uploading" } : x)));
      const r = await uploadOne(id, items[i]!.asset, { ...meta, title: items[i]!.title.trim() });
      setItems((xs) => xs.map((x, j) => (j !== i ? x
        : r.kind === "done" ? { ...x, state: r.photo.status === "pending" ? "pending" : "done" }
        : r.kind === "duplicate" ? { ...x, state: "duplicate" }
        : { ...x, state: "error", message: r.message })));
    }
    setRunning(false);
    for (const k of ["photos", "album", "albums", "tags", "queue"]) qc.invalidateQueries({ queryKey: [k] });
  };

  const waiting = items.filter((i) => i.state === "waiting").length;
  const pendingReview = items.filter((i) => i.state === "pending").length;

  return (
    <Screen>
      <Wrap>
        <TopBar title="Add photos" subtitle={album.data?.name}
          left={<IconButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }))} />} />
      </Wrap>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <Wrap style={{ gap: space.xl, paddingTop: space.sm }}>
          {items.length === 0 ? (
            <Empty icon="images-outline" title="Add photos" body={`${addPhotosHint} Original quality is kept, up to 25 MB per photo.`}
              action={<AddPhotoButtons onPicked={add} />} />
          ) : (
            <>
              {!finished && (
                <View style={{ gap: space.lg }}>
                  <Txt v="small" color="text2">These details apply to every photo below. You can change them later.</Txt>
                  {(folders.data?.length ?? 0) > 0 && (
                    <View style={{ gap: space.sm }}>
                      <Label>Folder</Label>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                        <Chip label="No folder" on={folderId === null} onPress={() => setFolderId(null)} />
                        {folders.data!.map((f) => <Chip key={f.id} label={"  ".repeat(f.depth - 1) + f.name} icon="folder-outline" on={folderId === f.id} onPress={() => setFolderId(f.id)} />)}
                      </ScrollView>
                    </View>
                  )}
                  <View style={{ gap: space.sm }}>
                    <Label>Tags</Label>
                    <TagField tags={tags} onChange={setTags} known={(albumTags.data ?? []).map((t) => t.name)} placeholder="e.g. goa trip, rahul" />
                  </View>
                  <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" multiline style={{ height: 80, paddingTop: 12, textAlignVertical: "top" }} />
                </View>
              )}

              <View style={{ gap: space.sm }}>
                <Label>{items.length === 1 ? "1 photo" : `${items.length} photos`}</Label>
                {items.map((it, i) => (
                  <View key={it.asset.uri + i} style={s.item}>
                    <Image source={it.asset.uri} style={[s.thumb, { backgroundColor: c.surface2 }]} contentFit="cover" />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {it.state === "waiting" ? (
                        <TextInput
                          value={it.title}
                          onChangeText={(v) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, title: v } : x)))}
                          placeholder="Title (optional)"
                          placeholderTextColor={c.text3}
                          maxLength={200}
                          style={[s.titleInput, { color: c.text, borderColor: c.border }]}
                        />
                      ) : (
                        <Txt v="smallStrong" numberOfLines={1}>{it.title || it.asset.fileName || "Photo"}</Txt>
                      )}
                      <StateLine item={it} />
                    </View>
                    {it.state === "waiting" && !running && (
                      <IconButton icon="close" label="Remove" size={18} onPress={() => setItems((xs) => xs.filter((_, j) => j !== i))} />
                    )}
                  </View>
                ))}
                {!running && !finished && <AddPhotoButtons compact onPicked={add} />}
              </View>

              {finished && pendingReview > 0 && (
                <View style={[s.note, { backgroundColor: c.accentSoft }]}>
                  <Icon name="time-outline" size={18} color={c.accent} />
                  <Txt v="small" style={{ flex: 1 }}>
                    {pendingReview === 1 ? "1 photo is" : `${pendingReview} photos are`} waiting for another admin to approve before everyone can see them.
                  </Txt>
                </View>
              )}
            </>
          )}
        </Wrap>
      </ScrollView>

      {items.length > 0 && (
        <View style={[s.footer, { paddingBottom: 12 + insets.bottom, backgroundColor: c.bg, borderTopColor: c.border }]}>
          <Wrap>
            {finished ? (
              <Button title="Done" onPress={() => router.back()} block />
            ) : (
              <Button title={waiting === 1 ? "Upload 1 photo" : `Upload ${waiting} photos`} onPress={start} loading={running} disabled={waiting === 0} block />
            )}
          </Wrap>
        </View>
      )}
    </Screen>
  );
}

function StateLine({ item }: { item: Item }) {
  const { c } = useTheme();
  const map: Record<Item["state"], [string, "text2" | "accent" | "danger" | "text3"]> = {
    waiting: ["", "text3"],
    uploading: ["Uploading…", "text2"],
    done: ["Added", "text2"],
    pending: ["Waiting for review", "accent"],
    duplicate: ["Skipped: already in this album", "text3"],
    error: [item.message ?? "Failed", "danger"],
  };
  const [text, color] = map[item.state];
  if (!text) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
      {item.state === "uploading" ? <ActivityIndicator size="small" color={c.text3} /> : item.state === "done" ? <Icon name="checkmark-circle" size={15} color={c.text2} /> : null}
      <Txt v="small" color={color}>{text}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: space.md },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
  titleInput: { height: 38, borderBottomWidth: 1, fontFamily: font.regular, fontSize: 15, outlineStyle: "none" } as object,
  note: { flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, alignItems: "center" },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
