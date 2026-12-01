import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";

import { Button, Empty, Icon, IconButton, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import { formatBytes } from "../../../lib/format";
import { ParsedAlbum } from "../../../lib/mosaicFile";
import { offline } from "../../../lib/offlineAlbums";
import { pickAlbumFile } from "../../../lib/pickAlbumFile";
import { ImportProgress, importIntoAlbum } from "../../../lib/transfer";
import type { Album } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { radius, space } from "../../../theme/tokens";

type Phase = "pick" | "reading" | "ready" | "importing" | "done";

/** Loads an offline album's photos as a ParsedAlbum, for "Copy to an online album". */
async function fromOffline(offlineId: string): Promise<ParsedAlbum> {
  const a = await offline.get(offlineId);
  if (!a) throw new Error("That offline album no longer exists.");
  const photos = [];
  for (const p of a.photos) {
    photos.push({ key: p.id, bytes: await offline.photoBytes(offlineId, p.id), mime: p.mime, width: p.width, height: p.height,
      title: p.title, description: p.description, tags: p.tags, takenAt: p.takenAt, folderPath: p.folderPath });
  }
  // Offline albums made in the app carry titles and tags, like .mosaic files.
  return { name: a.name, kind: a.source === "zip" ? "zip" : "mosaic", photos, folderPaths: a.folderPaths, skipped: 0 };
}

export default function ImportScreen() {
  useRequireAuth();
  const { id, offline: offlineId } = useLocalSearchParams<{ id: string; offline?: string }>();
  const { c } = useTheme();
  const qc = useQueryClient();
  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });

  const [phase, setPhase] = useState<Phase>(offlineId ? "reading" : "pick");
  const [parsed, setParsed] = useState<ParsedAlbum | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  useEffect(() => {
    if (!offlineId) return;
    fromOffline(offlineId)
      .then((p) => { setParsed(p); setPhase("ready"); })
      .catch((e: Error) => { setError(e.message); setPhase("pick"); });
  }, [offlineId]);

  const choose = async () => {
    setError(null);
    setPhase("reading");
    try {
      const p = await pickAlbumFile();
      if (!p) return setPhase("pick");
      setParsed(p);
      setPhase("ready");
    } catch (e) {
      setError((e as Error).message);
      setPhase("pick");
    }
  };

  const start = async () => {
    if (!parsed) return;
    setPhase("importing");
    setProgress({ done: 0, added: 0, pending: 0, duplicates: 0, failed: [] });
    try {
      await importIntoAlbum(id, parsed, setProgress);
    } catch (e) {
      setError((e as Error).message);
    }
    for (const k of ["photos", "album", "albums", "folders", "tags", "queue"]) qc.invalidateQueries({ queryKey: [k] });
    setPhase("done");
  };

  const total = parsed?.photos.length ?? 0;
  const bytes = parsed?.photos.reduce((n, p) => n + p.bytes.byteLength, 0) ?? 0;
  const free = album.data ? album.data.storage_limit_bytes - album.data.storage_used_bytes : Infinity;
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }));

  return (
    <Screen>
      <Wrap><TopBar title="Import photos" subtitle={album.data ? `Into ${album.data.name}` : undefined} left={<IconButton icon="close" label="Close" onPress={back} />} /></Wrap>
      <ScrollView>
        <Wrap style={{ maxWidth: 560, gap: space.lg, paddingTop: space.md, paddingBottom: 48 }}>
          {phase === "pick" && (
            <Empty
              icon="archive-outline"
              title="Import a .mosaic or .zip file"
              body="From a .mosaic file, titles, tags, descriptions and folders come along. From a .zip, folders become album folders. Photos already in this album are skipped."
              action={<Button title="Choose file" icon="folder-open-outline" onPress={choose} />}
            />
          )}
          {phase === "reading" && (
            <View style={s.center}><ActivityIndicator color={c.text3} /><Txt color="text2">Reading the file…</Txt></View>
          )}
          {parsed && phase !== "pick" && phase !== "reading" && (
            <View style={[s.card, { borderColor: c.border, backgroundColor: c.surface }]}>
              <Icon name="archive-outline" size={28} color={c.text} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyStrong">{parsed.name}</Txt>
                <Txt v="small" color="text2">
                  {total} {total === 1 ? "photo" : "photos"} · {parsed.folderPaths.length} {parsed.folderPaths.length === 1 ? "folder" : "folders"} · {formatBytes(bytes)}
                </Txt>
                <Txt v="small" color="text3">
                  {parsed.kind === "mosaic" ? "Titles, tags and descriptions included" : "Plain zip: photos won't have titles or tags"}
                  {parsed.skipped ? ` · ${parsed.skipped} other ${parsed.skipped === 1 ? "file" : "files"} ignored` : ""}
                </Txt>
              </View>
            </View>
          )}
          {phase === "ready" && bytes > free && (
            <View style={[s.note, { backgroundColor: c.dangerSoft }]}>
              <Icon name="alert-circle-outline" size={18} color={c.danger} />
              <Txt v="small" style={{ flex: 1 }}>Only {formatBytes(free)} is left in this album, so not every photo will fit.</Txt>
            </View>
          )}
          {phase === "ready" && (
            <>
              <Button title={`Import ${total} ${total === 1 ? "photo" : "photos"}`} onPress={start} block />
              {!offlineId && <Button title="Choose a different file" kind="text" small onPress={choose} />}
            </>
          )}
          {(phase === "importing" || phase === "done") && progress && (
            <View style={{ gap: space.sm }}>
              <View style={[s.bar, { backgroundColor: c.surface3 }]}>
                <View style={{ width: `${total ? (progress.done / total) * 100 : 0}%`, height: "100%", backgroundColor: c.accent, borderRadius: 3 }} />
              </View>
              <Txt v="small" color="text2">{phase === "importing" ? `Importing ${progress.done} of ${total}…` : "Finished"}</Txt>
            </View>
          )}
          {phase === "done" && progress && (
            <View style={{ gap: 6 }}>
              {progress.added > 0 && <Line icon="checkmark-circle" text={`${progress.added} added to the album`} />}
              {progress.pending > 0 && <Line icon="time-outline" tone="accent" text={`${progress.pending} waiting for another admin to approve`} />}
              {progress.duplicates > 0 && <Line icon="copy-outline" text={`${progress.duplicates} skipped: already in this album`} />}
              {progress.failed.length > 0 && <Line icon="alert-circle-outline" tone="danger" text={`${progress.failed.length} couldn't be imported: ${progress.failed[0]!.message}`} />}
              <Button title="Done" onPress={back} block style={{ marginTop: space.md }} />
            </View>
          )}
          {error && <Txt v="small" color="danger">{error}</Txt>}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

function Line({ icon, text, tone }: { icon: "checkmark-circle" | "time-outline" | "copy-outline" | "alert-circle-outline"; text: string; tone?: "accent" | "danger" }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <Icon name={icon} size={17} color={tone ? c[tone] : c.text2} />
      <Txt v="small" color={tone ?? "text2"} style={{ flex: 1 }}>{text}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  center: { alignItems: "center", gap: space.md, paddingVertical: 56 },
  card: { flexDirection: "row", gap: space.md, padding: space.lg, borderWidth: 1, borderRadius: radius.md, alignItems: "center" },
  note: { flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, alignItems: "center" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden" },
});
