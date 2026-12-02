import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Href, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BulkTagSheet } from "../../../components/BulkTagSheet";
import { EditDetailsSheet } from "../../../components/EditDetailsSheet";
import { FolderNameRequest, FolderNameSheet } from "../../../components/FolderNameSheet";
import { Masonry } from "../../../components/Masonry";
import { SelectionBar } from "../../../components/SelectionBar";
import { Menu, MenuItem } from "../../../components/Menu";
import { Sheet } from "../../../components/Sheet";
import { Field } from "../../../components/Field";
import { Button, Chip, Empty, Icon, IconButton, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { Viewer } from "../../../components/Viewer";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { confirm } from "../../../lib/confirm";
import { downloadPhoto } from "../../../lib/downloadPhoto";
import { offline } from "../../../lib/offlineAlbums";
import { fromGallery } from "../../../lib/pickPhotos";
import { pickedPhoto } from "../../../lib/upload";
import type { OfflineAlbum } from "../../../lib/offlineTypes";
import { pickAlbumFile } from "../../../lib/pickAlbumFile";
import type { Album, Photo } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { font, radius, space } from "../../../theme/tokens";

const WHERE = Platform.OS === "web" ? "in this browser" : "on this device";

/** Offline photos shaped like online ones, so the same grid and viewer can show them. */
function asPhotos(a: OfflineAlbum, urls: Record<string, string>): (Photo & { folderPath: string[] })[] {
  return a.photos.map((p) => ({
    id: `${a.id}:${p.id}`, // unique across albums (also the image cache key)
    folder_id: null, uploader_id: null, status: "approved", content_type: p.mime, size_bytes: 0,
    width: p.width, height: p.height, title: p.title, description: p.description, tags: p.tags,
    taken_at: p.takenAt, created_at: a.importedAt, updated_at: a.importedAt, url: urls[p.id] ?? null, folderPath: p.folderPath,
  }));
}

export default function OfflineAlbumScreen() {
  const { id, added, dupes, tag: tagParam } = useLocalSearchParams<{ id: string; added?: string; dupes?: string; tag?: string }>();
  const { c } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const [album, setAlbum] = useState<OfflineAlbum | null | undefined>(undefined);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [path, setPath] = useState<string[] | null>(null); // null = all photos
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | "more" | "copy" | "rename">(null);
  const [version, setVersion] = useState(0); // bump to reload after changes
  const [notice, setNotice] = useState<string | null>(() => {
    const a = Number(added ?? 0), d = Number(dupes ?? 0);
    if (!added) return null;
    return [a ? `${a} added` : "Nothing new added", d ? `${d} skipped as duplicates` : ""].filter(Boolean).join(" · ");
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<Photo | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null); // null = not selecting
  const [bulkOpen, setBulkOpen] = useState(false);
  const [folderAsk, setFolderAsk] = useState<FolderNameRequest | null>(null);
  // Arriving with ?tag= (e.g. "Review these photos" after merging tags): show just that tag.
  const [seenTagParam, setSeenTagParam] = useState<string | undefined>(undefined);
  if (tagParam !== seenTagParam) {
    setSeenTagParam(tagParam);
    if (tagParam) { setTag(tagParam); setPath(null); setQ(""); }
  }

  useEffect(() => {
    let cancelled = false;
    let made: Record<string, string> = {};
    offline.get(id).then(async (a) => {
      if (cancelled) return;
      setAlbum(a);
      if (a) {
        made = await offline.photoUrls(id, a.photos.map((p) => p.id));
        if (!cancelled) setUrls(made); else offline.release(made);
      }
    });
    return () => { cancelled = true; offline.release(made); };
  }, [id, version]);

  const reload = () => { setVersion((v) => v + 1); qc.invalidateQueries({ queryKey: ["offline"] }); };
  /** After editing details: re-read the album but keep the photo URLs (same photos). */
  const refreshDetails = async () => { setAlbum(await offline.get(id)); qc.invalidateQueries({ queryKey: ["offline"] }); };
  // Coming back from another screen (e.g. Tags): re-read titles/tags/folders. Photo URLs stay the same.
  useFocusEffect(useCallback(() => { offline.get(id).then((a) => { if (a) setAlbum(a); }); }, [id]));
  const photoId = (p: Photo) => p.id.split(":").pop()!;

  /** A cover image from the gallery. It isn't added to the album's photos. */
  const chooseCover = async () => {
    try {
      const [asset] = await fromGallery(1);
      if (!asset) return;
      const pic = await pickedPhoto(asset);
      await offline.setCoverImage(id, pic.bytes, pic.mime);
      await refreshDetails();
      setNotice("Cover updated");
    } catch (e) {
      await confirm("Couldn't set the cover", (e as Error).message);
    }
  };

  /** Merge a .mosaic/.zip into THIS album; duplicates are skipped. */
  const mergeFile = async () => {
    try {
      const parsed = await pickAlbumFile();
      if (!parsed) return;
      setBusy(`Adding photos from ${parsed.name}…`);
      const r = await offline.merge(id, parsed);
      setNotice([`${r.added} added from ${parsed.name}`, r.duplicates ? `${r.duplicates} skipped as duplicates` : ""].filter(Boolean).join(" · "));
      reload();
    } catch (e) {
      await confirm("Couldn't import this file", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const all = useMemo(() => (album ? asPhotos(album, urls) : []), [album, urls]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all
      .filter((p) => !path || p.folderPath.join("/") === path.join("/"))
      .filter((p) => !tag || p.tags.includes(tag))
      .filter((p) => !needle || p.title.toLowerCase().includes(needle) || p.tags.some((t) => t.includes(needle)))
      .sort((a, b) => (b.taken_at ?? "").localeCompare(a.taken_at ?? ""));
  }, [all, path, q, tag]);

  const knownTags = useMemo(() => [...new Set(album?.photos.flatMap((p) => p.tags) ?? [])].sort(), [album]);
  const toggle = (p: Photo) => setSelected((cur) => {
    const next = new Set(cur ?? []);
    if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
    return next;
  });

  // Folder management. New folders go inside the folder you're looking at (max 3 levels).
  const here = path ?? [];
  const canAddFolder = here.length < 3;
  const newFolder = () => setFolderAsk({ mode: "create", parentLabel: path ? path[path.length - 1]! : null, initial: "" });
  const submitFolder = async (name: string) => {
    if (folderAsk?.mode === "rename" && path) setPath(await offline.renameFolder(id, path, name));
    else setPath(await offline.createFolder(id, here, name));
    await refreshDetails();
  };
  const deleteFolder = async () => {
    if (!path) return;
    const where = path.length > 1 ? `“${path[path.length - 2]}”` : "the top of the album";
    if (!(await confirm(`Delete “${path[path.length - 1]}”?`, `The folder and any folders inside it are deleted. Photos in them are kept and moved to ${where}.`, "Delete folder", true))) return;
    await offline.deleteFolder(id, path);
    setPath(path.length > 1 ? path.slice(0, -1) : null);
    await refreshDetails();
  };

  const children = (album?.folderPaths ?? []).filter((fp) => fp.length === (path?.length ?? 0) + 1 && (!path || fp.slice(0, path.length).join("/") === path.join("/")));
  const albums = useQuery({ queryKey: ["albums"], queryFn: () => api<Album[]>("GET", "/albums"), enabled: !!user && sheet === "copy" });
  const back = () => (router.canGoBack() ? router.back() : router.replace("/offline" as Href));

  if (album === null) {
    return (
      <Screen>
        <Wrap><TopBar title="" left={<IconButton icon="arrow-back" label="Back" onPress={back} />} /></Wrap>
        <Empty icon="alert-circle-outline" title="This offline album isn't here anymore" body={`It may have been removed, or the ${Platform.OS === "web" ? "browser's data was cleared" : "app's data was cleared"}.`} />
      </Screen>
    );
  }

  const more: MenuItem[] = [
    ...(canAddFolder ? [{ label: path ? `New folder in “${path[path.length - 1]}”` : "New folder", icon: "folder-outline" as const, onPress: newFolder }] : []),
    ...(path ? [
      { label: `Rename “${path[path.length - 1]}”`, icon: "pencil-outline" as const, onPress: () => setFolderAsk({ mode: "rename", parentLabel: null, initial: path[path.length - 1]! }) },
      { label: `Delete “${path[path.length - 1]}”`, icon: "trash-outline" as const, danger: true, onPress: deleteFolder },
    ] : []),
    { label: "Add photos", icon: "add", onPress: () => router.push({ pathname: "/offline/[id]/add", params: path ? { id, folder: JSON.stringify(path) } : { id } }) },
    ...(album && album.photos.length > 0 ? [{ label: "Select photos to tag", icon: "checkmark-circle-outline" as const, onPress: () => setSelected(new Set()) }] : []),
    { label: "Import .mosaic or .zip", icon: "archive-outline", onPress: mergeFile },
    { label: "Download .mosaic", icon: "download-outline", onPress: () => router.push({ pathname: "/offline/[id]/export", params: { id } }) },
    ...(album && album.photos.length > 0 ? [{ label: "Manage tags", icon: "pricetags-outline" as const, onPress: () => router.push({ pathname: "/offline/[id]/tags", params: { id } }) }] : []),
    { label: "Rename", icon: "pencil-outline", onPress: () => { setNewName(album?.name ?? ""); setSheet("rename"); } },
    { label: "Choose a cover image", icon: "image-outline", onPress: chooseCover },
    ...(album?.coverImageId || album?.coverPhotoId ? [{ label: "Use automatic cover", icon: "albums-outline" as const, onPress: async () => { await offline.clearCover(id); await refreshDetails(); } }] : []),
    ...(user ? [{ label: "Copy to an online album", icon: "cloud-upload-outline" as const, onPress: () => setSheet("copy") }] : []),
    {
      label: `Remove from ${Platform.OS === "web" ? "this browser" : "this device"}`, icon: "trash-outline", danger: true, onPress: async () => {
        if (!(await confirm("Remove this album?", `"${album?.name}" will be deleted ${WHERE}. Your original file isn't affected.`, "Remove", true))) return;
        await offline.remove(id);
        qc.invalidateQueries({ queryKey: ["offline"] });
        router.replace("/offline" as Href);
      },
    },
  ];

  return (
    <Screen>
      <Wrap wide>
        <TopBar title={album?.name ?? ""} subtitle={album ? `${album.photos.length} photos · Offline, ${WHERE}` : undefined}
          left={<IconButton icon="arrow-back" label="Back" onPress={back} />}
          right={<IconButton icon="ellipsis-horizontal" label="Album options" onPress={() => setSheet("more")} />} />
      </Wrap>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <Wrap wide>
          {(notice || busy) && (
            <View style={[s.notice, { backgroundColor: c.accentSoft }]}>
              <Icon name={busy ? "hourglass-outline" : "checkmark-circle-outline"} size={18} color={c.accent} />
              <Txt v="small" style={{ flex: 1 }}>{busy ?? notice}</Txt>
              {!busy && <IconButton icon="close" size={16} label="Dismiss" onPress={() => setNotice(null)} />}
            </View>
          )}
          {offline.persistNote && album && album.photos.length > 0 && (
            <Txt v="small" color="text3" style={{ marginBottom: space.sm }}>{offline.persistNote}</Txt>
          )}
          {path && (
            <View style={s.crumbs}>
              <Pressable onPress={() => setPath(null)}><Txt v="small" color="text2">All photos</Txt></Pressable>
              {path.map((part, i) => (
                <View key={i} style={s.crumb}>
                  <Icon name="chevron-forward" size={12} color={c.text3} />
                  <Pressable onPress={() => setPath(path.slice(0, i + 1))}><Txt v="small" color={i === path.length - 1 ? "text" : "text2"}>{part}</Txt></Pressable>
                </View>
              ))}
            </View>
          )}
          {album && (children.length > 0 || !path || canAddFolder) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>
              {!path && <Chip label="All photos" on />}
              {children.map((fp) => <Chip key={fp.join("/")} label={fp[fp.length - 1]!} icon="folder-outline" onPress={() => setPath(fp)} />)}
              {canAddFolder && <Chip label="New folder" icon="add" onPress={newFolder} />}
            </ScrollView>
          )}
          <View style={[s.search, { backgroundColor: c.surface2 }]}>
            <Icon name="search-outline" size={19} color={c.text3} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search titles and tags" placeholderTextColor={c.text3} style={[s.input, { color: c.text }]} accessibilityLabel="Search titles and tags" />
            {q ? <IconButton icon="close" size={18} label="Clear search" onPress={() => setQ("")} /> : null}
          </View>
          {tag && <View style={{ flexDirection: "row", marginBottom: space.sm }}><Chip label={tag} on small icon="close" onPress={() => setTag(null)} /></View>}
          {album && shown.length === 0 ? (
            <Empty icon="search-outline" title="No photos here" body={q || tag ? "Try another search." : "This folder is empty."} />
          ) : (
            <Masonry photos={shown} selected={selected ?? undefined}
              onOpen={(i) => (selected ? toggle(shown[i]!) : setViewerIndex(i))}
              onLongPress={(i) => { if (!selected) setSelected(new Set([shown[i]!.id])); }} />
          )}
        </Wrap>
      </ScrollView>

      {selected ? (
        <SelectionBar count={selected.size} total={shown.length} onAll={() => setSelected(new Set(shown.map((p) => p.id)))} onNone={() => setSelected(new Set())}
          onTags={() => setBulkOpen(true)} onDone={() => setSelected(null)} />
      ) : (
        <View style={[s.fabWrap, { bottom: 20 + insets.bottom }]} pointerEvents="box-none">
          <Button title="Add photos" icon="add" onPress={() => router.push({ pathname: "/offline/[id]/add", params: path ? { id, folder: JSON.stringify(path) } : { id } })} style={s.fab} />
        </View>
      )}
      <Viewer
        photos={shown}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onTag={(t) => { setViewerIndex(null); setTag(t); }}
        actions={(p) => [{
          label: "Download photo", icon: "download-outline",
          onPress: () => { downloadPhoto(p).catch((e) => confirm("Couldn't download the photo", (e as Error).message)); },
        }, {
          label: "Edit details", icon: "create-outline", onPress: () => setEditing(p),
        }, ...(album?.coverPhotoId === photoId(p) && !album?.coverImageId ? [] : [{
          label: "Set as album cover", icon: "image-outline" as const, onPress: async () => {
            await offline.setCoverPhoto(id, photoId(p));
            await refreshDetails();
          },
        }]), {
          label: "Delete photo", icon: "trash-outline", danger: true, onPress: async () => {
            if (!(await confirm("Delete this photo?", `It will be removed from this offline album ${WHERE}.`, "Delete", true))) return;
            setViewerIndex(null);
            await offline.deletePhoto(id, p.id.split(":").pop()!);
            reload();
          },
        }]}
      />
      <FolderNameSheet request={folderAsk} onSubmit={submitFolder} onClose={() => setFolderAsk(null)} />
      <EditDetailsSheet photo={editing} known={knownTags} onClose={() => setEditing(null)}
        onSave={async (d) => { await offline.updatePhoto(id, photoId(editing!), d); await refreshDetails(); }} />
      <BulkTagSheet open={bulkOpen} onClose={() => setBulkOpen(false)} known={knownTags}
        selectedTags={all.filter((p) => selected?.has(p.id)).map((p) => p.tags)}
        onApply={async (add, remove) => {
          const n = await offline.bulkTags(id, [...(selected ?? [])].map((x) => x.split(":").pop()!), add, remove);
          await refreshDetails();
          setSelected(null);
          setNotice(n === 1 ? "Tags updated on 1 photo" : `Tags updated on ${n} photos`);
        }} />
      <Sheet open={sheet === "rename"} onClose={() => setSheet(null)} title="Rename album">
        <View style={{ gap: space.md }}>
          <Field value={newName} onChangeText={setNewName} maxLength={120} autoFocus />
          <Button title="Save" disabled={!newName.trim()} block onPress={async () => { await offline.rename(id, newName); setSheet(null); reload(); }} />
        </View>
      </Sheet>
      <Menu open={sheet === "more"} onClose={() => setSheet(null)} items={more} />
      <Sheet open={sheet === "copy"} onClose={() => setSheet(null)} title="Copy to an online album">
        <Txt v="small" color="text2" style={{ marginBottom: space.md }}>The photos, folders, titles and tags are uploaded to the album you pick. Photos already there are skipped.</Txt>
        {(albums.data ?? []).filter((a) => a.role !== "viewer").map((a) => (
          <Pressable key={a.id} onPress={() => { setSheet(null); router.push({ pathname: "/album/[id]/import", params: { id: a.id, offline: id } }); }}
            style={({ pressed }) => [s.pick, pressed && { backgroundColor: c.surface2 }]}>
            <Icon name="images-outline" size={19} />
            <Txt style={{ flex: 1 }}>{a.name}</Txt>
            <Icon name="chevron-forward" size={16} color={c.text3} />
          </Pressable>
        ))}
        {albums.isSuccess && albums.data.filter((a) => a.role !== "viewer").length === 0 && <Txt v="small" color="text2">You don&apos;t have an online album you can add to yet.</Txt>}
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  crumbs: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginBottom: space.sm },
  crumb: { flexDirection: "row", alignItems: "center", gap: 4 },
  search: { height: 42, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", paddingLeft: 12, gap: 6, marginTop: space.md, marginBottom: space.md },
  input: { flex: 1, minWidth: 0, height: 42, fontFamily: font.regular, fontSize: 15, outlineStyle: "none" } as object,
  notice: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingLeft: 14, paddingRight: 4, borderRadius: radius.md, marginBottom: space.md },
  fabWrap: { position: "absolute", right: 20 },
  fab: { height: 50, paddingHorizontal: 22, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  pick: { flexDirection: "row", alignItems: "center", gap: 12, height: 48, paddingHorizontal: 8, borderRadius: radius.sm, marginHorizontal: -8 },
});
