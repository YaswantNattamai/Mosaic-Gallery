import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BulkTagSheet } from "../../../components/BulkTagSheet";
import { EditDetailsSheet } from "../../../components/EditDetailsSheet";
import { Masonry } from "../../../components/Masonry";
import { ReportSheet, ReportTarget } from "../../../components/ReportSheet";
import { SelectionBar } from "../../../components/SelectionBar";
import { Menu, MenuItem } from "../../../components/Menu";
import { Sheet } from "../../../components/Sheet";
import { Avatar, Button, Chip, Dot, Empty, Icon, IconButton, Label, Screen, Segmented, TopBar, Txt, Wrap } from "../../../components/ui";
import { Viewer } from "../../../components/Viewer";
import { useWide } from "../../../components/Cards";
import { FolderNameRequest, FolderNameSheet } from "../../../components/FolderNameSheet";
import { FolderPicker, folderTree } from "../../../components/FolderPicker";
import { api } from "../../../lib/api";
import { useAuth, useRequireAuth } from "../../../lib/auth";
import { confirm } from "../../../lib/confirm";
import { downloadPhoto } from "../../../lib/downloadPhoto";
import { formatBytes } from "../../../lib/format";
import { Album, Folder, Photo, PhotoPage, SORT_LABELS, SortKey, TagCount, User } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { font, radius, space } from "../../../theme/tokens";

const PAGE = 60;
type Mode = "all" | "any";

export default function AlbumScreen() {
  useRequireAuth();
  const { id, tag: tagParam } = useLocalSearchParams<{ id: string; tag?: string }>();
  const { c } = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const [folderId, setFolderId] = useState<string | null>(null); // null = all photos
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("all");
  const [sort, setSort] = useState<SortKey>("taken");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | "filter" | "sort" | "more">(null);
  const [movingPhoto, setMovingPhoto] = useState<Photo | null>(null);
  // Arriving with ?tag= (e.g. "Review these photos" after merging tags): show just that tag.
  const [seenTagParam, setSeenTagParam] = useState<string | undefined>(undefined);
  if (tagParam !== seenTagParam) {
    setSeenTagParam(tagParam);
    if (tagParam) { setTags([tagParam]); setMode("all"); setFolderId(null); setQInput(""); }
  }
  const [editing, setEditing] = useState<Photo | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { user } = useAuth();
  const [selected, setSelected] = useState<Set<string> | null>(null); // null = not selecting
  const [bulkOpen, setBulkOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 250);
    return () => clearTimeout(t);
  }, [qInput]);

  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const folders = useQuery({ queryKey: ["folders", id], queryFn: () => api<Folder[]>("GET", `/albums/${id}/folders`) });
  const params = { q, tags, tag_mode: mode, folder_id: folderId, sort };
  const photos = useInfiniteQuery({
    queryKey: ["photos", id, params],
    queryFn: ({ pageParam }) => api<PhotoPage>("GET", `/albums/${id}/photos`, { query: { ...params, limit: PAGE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const items = useMemo(() => photos.data?.pages.flatMap((p) => p.items) ?? [], [photos.data]);
  const total = photos.data?.pages[0]?.total ?? 0;

  const a = album.data;
  const canEdit = a ? a.role !== "viewer" : false;
  const filtering = !!q || tags.length > 0;

  const refreshAll = () => qc.invalidateQueries({ predicate: (qq) => ["album", "albums", "photos", "folders", "tags"].includes(qq.queryKey[0] as string) });

  const albumTags = useQuery({
    queryKey: ["tags", id],
    queryFn: () => api<TagCount[]>("GET", `/albums/${id}/tags`, { query: { limit: 500 } }),
    enabled: !!editing || bulkOpen,
  });
  const knownTags = (albumTags.data ?? []).map((t) => t.name);
  const toggle = (p: Photo) => setSelected((cur) => {
    const next = new Set(cur ?? []);
    if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
    return next;
  });

  const deletePhoto = useMutation({
    mutationFn: (p: Photo) => api("DELETE", `/albums/${id}/photos/${p.id}`),
    onSuccess: () => { setViewerIndex(null); refreshAll(); },
  });

  // Folder navigation: chips show the children of the current folder; a breadcrumb leads back up.
  const allFolders = folders.data ?? [];
  const current = allFolders.find((f) => f.id === folderId) ?? null;
  const trail: Folder[] = [];
  for (let f = current; f; f = allFolders.find((x) => x.id === f!.parent_id) ?? null) trail.unshift(f);
  const children = allFolders.filter((f) => f.parent_id === folderId);

  // Folder management (creator and admins). New folders go inside the folder you're looking at.
  const [folderAsk, setFolderAsk] = useState<FolderNameRequest | null>(null);
  const canAddFolder = canEdit && (current?.depth ?? 0) < 3;
  const newFolder = () => setFolderAsk({ mode: "create", parentLabel: current?.name ?? null, initial: "" });
  const submitFolder = async (name: string) => {
    if (folderAsk?.mode === "rename" && current) {
      await api("PATCH", `/albums/${id}/folders/${current.id}`, { body: { name } });
    } else {
      const f = await api<Folder>("POST", `/albums/${id}/folders`, { body: { name, parent_id: folderId } });
      setFolderId(f.id);
    }
    qc.invalidateQueries({ queryKey: ["folders", id] });
  };
  const deleteFolder = async () => {
    if (!current) return;
    const where = trail.length > 1 ? `“${trail[trail.length - 2]!.name}”` : "the top of the album";
    if (!(await confirm(`Delete “${current.name}”?`, `The folder and any folders inside it are deleted. Photos in them are kept and moved to ${where}.`, "Delete folder", true))) return;
    await api("DELETE", `/albums/${id}/folders/${current.id}`);
    setFolderId(current.parent_id);
    refreshAll();
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y > contentSize.height - 800 && photos.hasNextPage && !photos.isFetchingNextPage) {
      photos.fetchNextPage();
    }
  };

  if (album.isError) {
    return (
      <Screen>
        <Wrap><TopBar title="" left={<IconButton icon="arrow-back" label="Back" onPress={() => router.replace("/")} />} /></Wrap>
        <Empty icon="alert-circle-outline" title="Couldn't open this album" body={album.error.message}
          action={<Button title="Back to albums" kind="line" small onPress={() => router.replace("/")} />} />
      </Screen>
    );
  }

  const transferItems: MenuItem[] = canEdit
    ? [
        ...(items.length > 0 ? [{ label: "Select photos to tag", icon: "checkmark-circle-outline" as const, onPress: () => setSelected(new Set<string>()) }] : []),
        { label: "Manage tags", icon: "pricetags-outline", onPress: () => router.push({ pathname: "/album/[id]/tags", params: { id } }) },
        { label: "Download .mosaic", icon: "download-outline", onPress: () => router.push({ pathname: "/album/[id]/export", params: { id } }) },
        { label: "Import .mosaic or .zip", icon: "archive-outline", onPress: () => router.push({ pathname: "/album/[id]/import", params: { id } }) },
      ]
    : [];
  // Delete / leave live in Album settings.
  const folderItems: MenuItem[] = !canEdit ? [] : [
    ...(canAddFolder ? [{ label: current ? `New folder in “${current.name}”` : "New folder", icon: "folder-outline" as const, onPress: newFolder }] : []),
    ...(current ? [
      { label: `Rename “${current.name}”`, icon: "pencil-outline" as const, onPress: () => setFolderAsk({ mode: "rename", parentLabel: null, initial: current.name }) },
      { label: `Delete “${current.name}”`, icon: "trash-outline" as const, danger: true, onPress: deleteFolder },
    ] : []),
  ];
  const moreItems: MenuItem[] = !a ? [] : [
    ...folderItems,
    { label: canEdit ? "Members and invites" : "Members", icon: "people-outline", onPress: () => router.push({ pathname: "/album/[id]/members", params: { id } }) },
    { label: "Album settings", icon: "settings-outline", onPress: () => router.push({ pathname: "/album/[id]/settings", params: { id } }) },
    ...transferItems,
  ];

  return (
    <Screen>
      <Wrap wide>
        <TopBar
          title={a?.name ?? ""}
          subtitle={a ? (wide ? `${a.photo_count} photos · ${a.plan === "free" ? "Free" : "Premium"} album` : `${a.photo_count} photos · ${formatBytes(a.storage_used_bytes)} of ${formatBytes(a.storage_limit_bytes)} · ${a.plan === "free" ? "Free" : "Premium"}`) : undefined}
          left={<IconButton icon="arrow-back" label="Back to albums" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
          right={
            <>
              {wide && a && <HeaderExtras albumId={id} album={a} />}
              <IconButton icon="ellipsis-horizontal" label="Album options" onPress={() => setSheet("more")} />
            </>
          }
        />
      </Wrap>

      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={64}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={photos.isRefetching && !photos.isFetchingNextPage} onRefresh={refreshAll} tintColor={c.text3} />}
      >
        <Wrap wide>
          <View style={wide ? s.columns : undefined}>
          {wide && <FolderTree folders={allFolders} current={folderId} total={a?.photo_count ?? 0} onSelect={setFolderId} onNew={canAddFolder ? newFolder : undefined} newLabel={current ? `New folder in “${current.name}”` : "New folder"} />}
          <View style={wide ? { flex: 1, minWidth: 0 } : undefined}>
          {a && canEdit && a.pending_count > 0 && (
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/album/[id]/queue", params: { id } })} style={[s.notice, { backgroundColor: c.accentSoft }]}>
              <Dot color={c.accent} />
              <Txt style={{ flex: 1 }}>
                <Txt v="bodyStrong">{a.pending_count}</Txt> {a.pending_count === 1 ? "photo" : "photos"} waiting for review
              </Txt>
              <Txt v="smallStrong">Review</Txt>
              <Icon name="chevron-forward" size={16} color={c.text} />
            </Pressable>
          )}

          {!wide && trail.length > 0 && (
            <View style={s.crumbs}>
              <Pressable onPress={() => setFolderId(null)}><Txt v="small" color="text2">All photos</Txt></Pressable>
              {trail.map((f, i) => (
                <View key={f.id} style={s.crumb}>
                  <Icon name="chevron-forward" size={12} color={c.text3} />
                  <Pressable onPress={() => setFolderId(f.id)} disabled={i === trail.length - 1}>
                    <Txt v="small" color={i === trail.length - 1 ? "text" : "text2"}>{f.name}</Txt>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {!wide && (children.length > 0 || folderId === null || canAddFolder) && (allFolders.length > 0 || canEdit) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>
              {folderId === null && <Chip label="All photos" on />}
              {children.map((f) => <Chip key={f.id} label={f.name} icon="folder-outline" onPress={() => setFolderId(f.id)} />)}
              {canAddFolder && <Chip label="New folder" icon="add" onPress={newFolder} />}
            </ScrollView>
          )}

          <View style={s.tools}>
            <View style={[s.search, { backgroundColor: c.surface2 }]}>
              <Icon name="search-outline" size={19} color={c.text3} />
              <TextInput
                value={qInput}
                onChangeText={setQInput}
                placeholder="Search titles and tags"
                placeholderTextColor={c.text3}
                style={[s.searchInput, { color: c.text }]}
                returnKeyType="search"
                autoCorrect={false}
                accessibilityLabel="Search titles and tags"
              />
              {qInput ? <IconButton icon="close" size={18} label="Clear search" onPress={() => setQInput("")} /> : null}
            </View>
            <ToolButton icon="options-outline" label="Filter" badge={tags.length || undefined} onPress={() => setSheet("filter")} />
            <ToolButton icon="swap-vertical-outline" label={SORT_LABELS[sort]} onPress={() => setSheet("sort")} />
          </View>

          {tags.length > 0 && (
            <View style={s.active}>
              {tags.map((t) => <Chip key={t} label={t} on small icon="close" onPress={() => setTags(tags.filter((x) => x !== t))} />)}
              {tags.length > 1 && <Txt v="small" color="text3">{mode === "all" ? "all must match" : "any can match"}</Txt>}
              <Button title="Clear" kind="text" small onPress={() => setTags([])} />
            </View>
          )}
          {filtering && photos.isSuccess && <Txt v="small" color="text2" style={{ marginBottom: space.sm }}>{total === 1 ? "1 photo" : `${total} photos`}</Txt>}

          {photos.isPending ? (
            <View style={{ height: 300 }} />
          ) : photos.isError ? (
            <Empty icon="cloud-offline-outline" title="Couldn't load photos" body={photos.error.message} action={<Button title="Try again" kind="line" small onPress={() => photos.refetch()} />} />
          ) : items.length === 0 ? (
            filtering ? (
              <Empty icon="search-outline" title="No photos match" body="Try another search, or clear the filters."
                action={<Button title="Clear filters" kind="line" small onPress={() => { setQInput(""); setTags([]); }} />} />
            ) : (
              <Empty icon="images-outline" title={folderId ? "This folder is empty" : "No photos yet"} body={canEdit ? "Add the first photos to this album." : "Photos will appear here once they're added."} />
            )
          ) : (
            <Masonry photos={items} selected={selected ?? undefined}
              onOpen={(i) => (selected ? toggle(items[i]!) : setViewerIndex(i))}
              onLongPress={canEdit ? (i) => { if (!selected) setSelected(new Set([items[i]!.id])); } : undefined} />
          )}
          </View>
          </View>
        </Wrap>
      </ScrollView>

      {selected ? (
        <SelectionBar count={selected.size} total={items.length} onAll={() => setSelected(new Set(items.map((p) => p.id)))} onNone={() => setSelected(new Set())}
          onTags={() => setBulkOpen(true)} onDone={() => setSelected(null)} />
      ) : canEdit && (
        <View style={[s.fabWrap, { bottom: 20 + insets.bottom }]} pointerEvents="box-none">
          <Button title="Upload" icon="add" onPress={() => router.push({ pathname: "/album/[id]/upload", params: { id, folder: folderId ?? "" } })} style={s.fab} />
        </View>
      )}

      <Viewer
        photos={items}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onTag={(t) => { setViewerIndex(null); setTags([t]); setMode("all"); }}
        actions={(p) => [{
          label: "Download photo", icon: "download-outline",
          onPress: () => { downloadPhoto(p).catch((e) => confirm("Couldn't download the photo", (e as Error).message)); },
        }, ...(!canEdit ? [] : [{
          label: "Edit details", icon: "create-outline", onPress: () => setEditing(p),
        }, ...(a?.cover_photo_id === p.id ? [] : [{
          label: "Set as album cover", icon: "image-outline", onPress: async () => {
            try {
              qc.setQueryData(["album", id], await api<Album>("PUT", `/albums/${id}/cover`, { body: { photo_id: p.id } }));
              qc.invalidateQueries({ queryKey: ["albums"] });
            } catch (e) { await confirm("Couldn't set the cover", (e as Error).message); }
          },
        }]), {
          label: "Move to folder", icon: "folder-open-outline", onPress: () => setMovingPhoto(p),
        }, {
          label: "Delete photo", icon: "trash-outline", danger: true, onPress: async () => {
            if (await confirm("Delete this photo?", "It will be removed for everyone in the album.", "Delete", true)) deletePhoto.mutate(p);
          },
        }]) as MenuItem[], ...(p.uploader_id && p.uploader_id === user?.id ? [] : [{
          label: "Report photo", icon: "flag-outline" as const, onPress: () => setReporting({ albumId: id, photoId: p.id, label: p.title || "this photo" }),
        }])]}
      />

      <FilterSheet key={sheet === "filter" ? "open" : "closed"} albumId={id} open={sheet === "filter"} onClose={() => setSheet(null)} tags={tags} mode={mode}
        onApply={(t, m) => { setTags(t); setMode(m); setSheet(null); }} />
      <Menu open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort by"
        items={(Object.keys(SORT_LABELS) as SortKey[]).map((k) => ({ label: SORT_LABELS[k], checked: k === sort, onPress: () => setSort(k) }))} />
      <Menu open={sheet === "more"} onClose={() => setSheet(null)} items={moreItems} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
      <EditDetailsSheet photo={editing} known={knownTags} onClose={() => setEditing(null)}
        onSave={async (d) => { await api<Photo>("PATCH", `/albums/${id}/photos/${editing!.id}`, { body: d }); refreshAll(); }} />
      <BulkTagSheet open={bulkOpen} onClose={() => setBulkOpen(false)} known={knownTags}
        selectedTags={items.filter((p) => selected?.has(p.id)).map((p) => p.tags)}
        onApply={async (add, remove) => {
          await api<{ updated: number }>("POST", `/albums/${id}/photos/bulk-tags`, { body: { photo_ids: [...(selected ?? [])], add, remove } });
          setSelected(null);
          refreshAll();
        }} />
      <FolderNameSheet request={folderAsk} onSubmit={submitFolder} onClose={() => setFolderAsk(null)} />
      <FolderPicker albumId={id} photo={movingPhoto} onClose={() => setMovingPhoto(null)} />
    </Screen>
  );
}

/** Laptop: folders as a tree in a left column (replaces the chips). */
function FolderTree({ folders, current, total, onSelect, onNew, newLabel }: {
  folders: Folder[]; current: string | null; total: number; onSelect: (id: string | null) => void; onNew?: () => void; newLabel: string;
}) {
  const { c } = useTheme();
  const row = (key: string, label: string, on: boolean, depth: number, icon: "images-outline" | "folder-outline" | "folder-open-outline", onPress: () => void, count?: number) => (
    <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [s.treeItem, { paddingLeft: 10 + depth * 18 }, (on || hovered) && { backgroundColor: c.surface2 }]}>
      <Icon name={icon} size={18} color={on ? c.text : c.text2} />
      <Txt v={on ? "smallStrong" : "small"} color={on ? "text" : "text2"} numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>{label}</Txt>
      {count !== undefined && <Txt v="small" color="text3" style={{ fontSize: 12 }}>{count}</Txt>}
    </Pressable>
  );
  return (
    <View style={s.tree} accessibilityRole="menu" accessibilityLabel="Folders">
      <Label style={{ paddingHorizontal: 10, marginBottom: 8 }}>Folders</Label>
      {row("all", "All photos", current === null, 0, "images-outline", () => onSelect(null), total)}
      {folderTree(folders).map((f) => row(f.id, f.name, current === f.id, f.depth - 1, current === f.id ? "folder-open-outline" : "folder-outline", () => onSelect(f.id)))}
      {folders.length === 0 && <Txt v="small" color="text3" style={{ paddingHorizontal: 10, marginTop: 4 }}>No folders yet</Txt>}
      {onNew && (
        <Pressable accessibilityRole="button" onPress={onNew}
          style={({ hovered }: { hovered?: boolean }) => [s.treeItem, { paddingLeft: 10, marginTop: 6 }, hovered && { backgroundColor: c.surface2 }]}>
          <Icon name="add" size={18} color={c.text2} />
          <Txt v="small" color="text2" numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>{newLabel}</Txt>
        </Pressable>
      )}
    </View>
  );
}

/** Laptop header: member avatars and a storage bar. */
function HeaderExtras({ albumId, album }: { albumId: string; album: Album }) {
  const { c } = useTheme();
  const members = useQuery({ queryKey: ["members", albumId], queryFn: () => api<{ user: User; role: string }[]>("GET", `/albums/${albumId}/members`) });
  const list = members.data ?? [];
  const pct = Math.min(100, (album.storage_used_bytes / Math.max(1, album.storage_limit_bytes)) * 100);
  return (
    <View style={s.extras}>
      {list.length > 0 && (
        <Pressable style={{ flexDirection: "row", alignItems: "center" }} accessibilityRole="button" accessibilityLabel={`${list.length} members. Show members`}
          onPress={() => router.push({ pathname: "/album/[id]/members", params: { id: albumId } })}>
          {list.slice(0, 4).map((m, i) => (
            <View key={m.user.id} style={{ marginLeft: i ? -7 : 0, borderRadius: 16, borderWidth: 2, borderColor: c.bg }}>
              <Avatar name={m.user.name || m.user.email} size={28} />
            </View>
          ))}
          {list.length > 4 && <Txt v="small" color="text2" style={{ marginLeft: 6 }}>+{list.length - 4}</Txt>}
        </Pressable>
      )}
      <View style={{ width: 150 }}>
        <Txt v="small" color="text2" style={{ fontSize: 12.5 }}>{formatBytes(album.storage_used_bytes)} of {formatBytes(album.storage_limit_bytes)}</Txt>
        <View style={[s.meter, { backgroundColor: c.surface3 }]}><View style={{ width: `${pct}%`, height: "100%", backgroundColor: c.text, borderRadius: 2 }} /></View>
      </View>
    </View>
  );
}

function ToolButton({ icon, label, badge, onPress }: { icon: "options-outline" | "swap-vertical-outline"; label: string; badge?: number; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [s.toolBtn, { backgroundColor: pressed ? c.surface3 : c.surface2 }]}>
      <Icon name={icon} size={19} color={c.text} />
      {badge ? <View style={[s.badge, { backgroundColor: c.accent }]}><Txt v="smallStrong" style={{ color: c.onAccent, fontSize: 11 }}>{badge}</Txt></View> : null}
    </Pressable>
  );
}

function FilterSheet({ albumId, open, onClose, tags, mode, onApply }: {
  albumId: string; open: boolean; onClose: () => void; tags: string[]; mode: Mode; onApply: (t: string[], m: Mode) => void;
}) {
  const [draft, setDraft] = useState<string[]>(tags);
  const [draftMode, setDraftMode] = useState<Mode>(mode);
  const all = useQuery({ queryKey: ["tags", albumId], queryFn: () => api<TagCount[]>("GET", `/albums/${albumId}/tags`, { query: { limit: 500 } }), enabled: open });

  return (
    <Sheet open={open} onClose={onClose} title="Filter by tags" right={<Button title="Reset" kind="text" small onPress={() => setDraft([])} />}>
      <Segmented<Mode> value={draftMode} onChange={setDraftMode} options={[{ value: "all", label: "Has all selected" }, { value: "any", label: "Has any selected" }]} />
      <View style={[s.active, { marginTop: space.lg, marginBottom: space.xl }]}>
        {all.data?.length === 0 && <Txt v="small" color="text2">No tags in this album yet.</Txt>}
        {all.data?.map((t) => {
          const on = draft.includes(t.name);
          return <Chip key={t.name} label={t.name} count={t.count} on={on} onPress={() => setDraft(on ? draft.filter((x) => x !== t.name) : [...draft, t.name])} />;
        })}
      </View>
      <Button title={draft.length ? `Show photos with ${draft.length === 1 ? "this tag" : "these tags"}` : "Show all photos"} onPress={() => onApply(draft, draftMode)} block />
    </Sheet>
  );
}

const s = StyleSheet.create({
  columns: { flexDirection: "row", gap: 32, alignItems: "flex-start" },
  tree: { width: 220, paddingTop: space.xs },
  treeItem: { height: 36, paddingRight: 10, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 10 },
  extras: { flexDirection: "row", alignItems: "center", gap: 20, marginRight: 8 },
  meter: { height: 4, borderRadius: 2, overflow: "hidden", marginTop: 5 },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingLeft: 14, paddingRight: 10, borderRadius: radius.md, marginTop: space.xs, marginBottom: space.md },
  crumbs: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginBottom: space.sm },
  crumb: { flexDirection: "row", alignItems: "center", gap: 4 },
  tools: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.md, marginBottom: space.sm },
  search: { flex: 1, minWidth: 0, height: 42, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", paddingLeft: 12, gap: 6 },
  searchInput: { flex: 1, minWidth: 0, height: 42, fontFamily: font.regular, fontSize: 15, outlineStyle: "none" } as object,
  toolBtn: { width: 42, height: 42, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  active: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: space.sm },
  fabWrap: { position: "absolute", right: 20 },
  fab: { height: 50, paddingHorizontal: 22, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
});
