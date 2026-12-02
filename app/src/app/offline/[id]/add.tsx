import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddPhotoButtons } from "../../../components/AddPhotoButtons";
import { TagField } from "../../../components/TagField";
import { Field } from "../../../components/Field";
import { Button, Chip, Empty, IconButton, Label, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { offline } from "../../../lib/offlineAlbums";
import type { OfflineAlbum } from "../../../lib/offlineTypes";
import { addPhotosHint } from "../../../lib/pickPhotos";
import { pickedPhoto } from "../../../lib/upload";
import { useTheme } from "../../../theme/ThemeProvider";
import { font, radius, space } from "../../../theme/tokens";

type Item = { asset: ImagePicker.ImagePickerAsset; title: string };

/** Add photos from the gallery to an offline album. Saved on this phone / in this browser only. */
export default function AddOfflinePhotos() {
  const { id, folder: folderParam } = useLocalSearchParams<{ id: string; folder?: string }>();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [album, setAlbum] = useState<OfflineAlbum | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  // null = no folder. Opened from inside a folder: that folder is picked already.
  const [folder, setFolder] = useState<string[] | null>(() => {
    try { const p = folderParam ? JSON.parse(folderParam) : null; return Array.isArray(p) && p.length ? (p as string[]) : null; } catch { return null; }
  });
  const [newFolder, setNewFolder] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { offline.get(id).then(setAlbum); }, [id]);

  /** Photos from the camera or the gallery (AddPhotoButtons). */
  const add = (assets: ImagePicker.ImagePickerAsset[]) => setItems((prev) => [...prev, ...assets.map((asset) => ({ asset, title: "" }))]);

  const knownTags = [...new Set(album?.photos.flatMap((p) => p.tags) ?? [])];

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const path = newFolder.trim() ? [...(folder ?? []), newFolder.trim()].slice(0, 3) : folder ?? [];
      const photos = [];
      for (const it of items) {
        const p = await pickedPhoto(it.asset);
        photos.push({ ...p, title: it.title.trim(), description: description.trim(), tags, folderPath: path });
      }
      const r = await offline.addPhotos(id, photos, setProgress);
      qc.invalidateQueries({ queryKey: ["offline"] });
      router.replace({ pathname: "/offline/[id]", params: { id, added: String(r.added), dupes: String(r.duplicates) } });
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/offline/[id]", params: { id } }));

  return (
    <Screen>
      <Wrap><TopBar title="Add photos" subtitle={album?.name} left={<IconButton icon="close" label="Close" onPress={back} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <Wrap style={{ gap: space.xl, paddingTop: space.sm }}>
          {items.length === 0 ? (
            <Empty icon="images-outline" title="Add photos" body={`${addPhotosHint} Saved in original quality, only ${Platform.OS === "web" ? "in this browser" : "on this phone"}.`} action={<AddPhotoButtons onPicked={add} />} />
          ) : (
            <>
              <View style={{ gap: space.lg }}>
                <Txt v="small" color="text2">These details apply to every photo below.</Txt>
                <View style={{ gap: space.sm }}>
                  <Label>Folder</Label>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                    <Chip label="No folder" on={folder === null} onPress={() => setFolder(null)} />
                    {(album?.folderPaths ?? []).map((p) => (
                      <Chip key={p.join("/")} label={p.join(" / ")} icon="folder-outline" on={folder?.join("/") === p.join("/")} onPress={() => setFolder(p)} />
                    ))}
                  </ScrollView>
                  {(folder?.length ?? 0) < 3 && (
                    <Field value={newFolder} onChangeText={setNewFolder} placeholder={folder ? `New folder inside “${folder[folder.length - 1]}” (optional)` : "Or a new folder name (optional)"} maxLength={100} />
                  )}
                </View>
                <View style={{ gap: space.sm }}>
                  <Label>Tags</Label>
                  <TagField tags={tags} onChange={setTags} known={knownTags} placeholder="e.g. important, week 3" />
                </View>
                <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" multiline style={{ height: 80, paddingTop: 12, textAlignVertical: "top" }} />
              </View>
              <View style={{ gap: space.sm }}>
                <Label>{items.length === 1 ? "1 photo" : `${items.length} photos`}</Label>
                {items.map((it, i) => (
                  <View key={it.asset.uri + i} style={s.item}>
                    <Image source={it.asset.uri} style={[s.thumb, { backgroundColor: c.surface2 }]} contentFit="cover" />
                    <TextInput
                      value={it.title}
                      onChangeText={(v) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, title: v } : x)))}
                      placeholder="Title (optional)"
                      placeholderTextColor={c.text3}
                      maxLength={200}
                      editable={!saving}
                      style={[s.titleInput, { color: c.text, borderColor: c.border }]}
                    />
                    {!saving && <IconButton icon="close" label="Remove" size={18} onPress={() => setItems((xs) => xs.filter((_, j) => j !== i))} />}
                  </View>
                ))}
                {!saving && <AddPhotoButtons compact onPicked={add} />}
              </View>
              {error && <Txt v="small" color="danger">{error}</Txt>}
            </>
          )}
        </Wrap>
      </ScrollView>
      {items.length > 0 && (
        <View style={[s.footer, { paddingBottom: 12 + insets.bottom, backgroundColor: c.bg, borderTopColor: c.border }]}>
          <Wrap>
            <Button
              title={saving ? `Saving ${progress} of ${items.length}…` : items.length === 1 ? "Add 1 photo" : `Add ${items.length} photos`}
              onPress={save}
              loading={saving && progress === 0}
              disabled={saving}
              block
            />
          </Wrap>
        </View>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: space.md },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
  titleInput: { flex: 1, height: 38, borderBottomWidth: 1, fontFamily: font.regular, fontSize: 15, outlineStyle: "none" } as object,
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
