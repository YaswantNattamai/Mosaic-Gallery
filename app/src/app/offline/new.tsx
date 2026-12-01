import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Field } from "../../components/Field";
import { Button, Icon, IconButton, IconName, Screen, TopBar, Txt, Wrap } from "../../components/ui";
import { formatBytes } from "../../lib/format";
import type { ParsedAlbum } from "../../lib/mosaicFile";
import { offline } from "../../lib/offlineAlbums";
import { pickAlbumFile } from "../../lib/pickAlbumFile";
import { useTheme } from "../../theme/ThemeProvider";
import { radius, space } from "../../theme/tokens";

type Mode = null | "empty" | "file";

/** New offline album: start empty and add photos, or create it from a .mosaic / .zip file. */
export default function NewOfflineAlbum() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState("");
  const [parsed, setParsed] = useState<ParsedAlbum | null>(null);
  const [busy, setBusy] = useState<null | "reading" | "saving">(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const createEmpty = async () => {
    setBusy("saving");
    try {
      const id = await offline.create(name);
      qc.invalidateQueries({ queryKey: ["offline"] });
      router.replace({ pathname: "/offline/[id]/add", params: { id } });
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const chooseFile = async () => {
    setError(null);
    setMode("file");
    setBusy("reading");
    try {
      const p = await pickAlbumFile();
      setParsed(p);
      if (p) setName(p.name);
      else if (!parsed) setMode(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const createFromFile = async () => {
    if (!parsed) return;
    setBusy("saving");
    setProgress(0);
    try {
      const id = await offline.saveAsNew({ ...parsed, name: name.trim() || parsed.name }, setProgress);
      qc.invalidateQueries({ queryKey: ["offline"] });
      router.replace({ pathname: "/offline/[id]", params: { id } });
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const bytes = parsed?.photos.reduce((n, p) => n + p.bytes.byteLength, 0) ?? 0;

  return (
    <Screen>
      <Wrap><TopBar title="New offline album" left={<IconButton icon="close" label="Cancel" onPress={back} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Wrap style={{ maxWidth: 560, gap: space.lg, paddingTop: space.md, paddingBottom: 48 }}>
          {offline.persistNote && (
            <View style={[s.note, { backgroundColor: c.surface2 }]}>
              <Icon name="information-circle-outline" size={18} />
              <Txt v="small" color="text2" style={{ flex: 1 }}>{offline.persistNote}</Txt>
            </View>
          )}

          {mode === null && (
            <>
              <Choice icon="images-outline" title="Start empty" body="Name it, then add photos from your camera or gallery." onPress={() => setMode("empty")} />
              <Choice icon="archive-outline" title="From a .mosaic or .zip file" body="Folders come along; from a .mosaic, titles, tags and descriptions too." onPress={chooseFile} />
            </>
          )}

          {mode === "empty" && (
            <>
              <Field label="Album name" value={name} onChangeText={setName} placeholder="e.g. Physics notes" maxLength={120} autoFocus onSubmitEditing={createEmpty} />
              <Button title="Create and add photos" onPress={createEmpty} loading={busy === "saving"} disabled={!name.trim()} block />
              <Button title="Back" kind="text" small onPress={() => setMode(null)} />
            </>
          )}

          {mode === "file" && busy === "reading" && (
            <View style={s.center}><ActivityIndicator color={c.text3} /><Txt color="text2">Reading the file…</Txt></View>
          )}

          {mode === "file" && parsed && busy !== "reading" && (
            <>
              <View style={[s.card, { borderColor: c.border, backgroundColor: c.surface }]}>
                <Icon name="archive-outline" size={28} color={c.text} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="small" color="text2">
                    {parsed.photos.length} {parsed.photos.length === 1 ? "photo" : "photos"} · {parsed.folderPaths.length} {parsed.folderPaths.length === 1 ? "folder" : "folders"} · {formatBytes(bytes)}
                  </Txt>
                  <Txt v="small" color="text3">
                    {parsed.kind === "mosaic" ? "Titles, tags and descriptions included" : "Plain zip: photos won't have titles or tags"}
                    {parsed.skipped ? ` · ${parsed.skipped} other ${parsed.skipped === 1 ? "file" : "files"} ignored` : ""}
                  </Txt>
                </View>
              </View>
              <Field label="Album name" value={name} onChangeText={setName} maxLength={120} />
              {busy === "saving" ? (
                <View style={{ gap: space.sm }}>
                  <View style={[s.bar, { backgroundColor: c.surface3 }]}>
                    <View style={{ width: `${(progress / parsed.photos.length) * 100}%`, height: "100%", backgroundColor: c.accent, borderRadius: 3 }} />
                  </View>
                  <Txt v="small" color="text2">Saving {progress} of {parsed.photos.length}…</Txt>
                </View>
              ) : (
                <>
                  <Button title="Create offline album" onPress={createFromFile} disabled={!name.trim()} block />
                  <Button title="Choose a different file" kind="text" small onPress={chooseFile} />
                </>
              )}
            </>
          )}
          {error && <Txt v="small" color="danger">{error}</Txt>}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

function Choice({ icon, title, body, onPress }: { icon: IconName; title: string; body: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.choice, { borderColor: c.border, backgroundColor: pressed || hovered ? c.surface2 : c.surface }]}
    >
      <Icon name={icon} size={22} color={c.text} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="bodyStrong">{title}</Txt>
        <Txt v="small" color="text2">{body}</Txt>
      </View>
      <Icon name="chevron-forward" size={18} color={c.text3} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  note: { flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, alignItems: "center" },
  center: { alignItems: "center", gap: space.md, paddingVertical: 40 },
  card: { flexDirection: "row", gap: space.md, padding: space.lg, borderWidth: 1, borderRadius: radius.md, alignItems: "center" },
  choice: { flexDirection: "row", gap: space.md, padding: space.lg, borderWidth: 1, borderRadius: radius.md, alignItems: "center" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden" },
});
