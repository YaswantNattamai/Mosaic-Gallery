import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { FolderPicker } from "../../../components/FolderPicker";
import { Menu, MenuItem } from "../../../components/Menu";
import { Viewer } from "../../../components/Viewer";
import { Avatar, Button, Empty, Icon, IconButton, Screen, Tag, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useAuth, useRequireAuth } from "../../../lib/auth";
import { confirm } from "../../../lib/confirm";
import { timeAgo } from "../../../lib/format";
import type { Album, Folder, Photo, User } from "../../../lib/types";
import { gridSource } from "../../../components/Masonry";
import { useTheme } from "../../../theme/ThemeProvider";
import { radius, space } from "../../../theme/tokens";

const TTL_DAYS = 7;

export default function Queue() {
  useRequireAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const [now] = useState(() => Date.now());
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [movingPhoto, setMovingPhoto] = useState<Photo | null>(null);

  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const queue = useQuery({ queryKey: ["queue", id], queryFn: () => api<Photo[]>("GET", `/albums/${id}/queue`) });
  const folders = useQuery({ queryKey: ["folders", id], queryFn: () => api<Folder[]>("GET", `/albums/${id}/folders`) });
  const folderName = (fid: string | null) => (fid ? folders.data?.find((f) => f.id === fid)?.name ?? "…" : "No folder");
  const members = useQuery({ queryKey: ["members", id], queryFn: () => api<{ user: User; role: string }[]>("GET", `/albums/${id}/members`) });
  const nameOf = (uid: string | null) => {
    const m = members.data?.find((x) => x.user.id === uid)?.user;
    return uid === user?.id ? "You" : m?.name || m?.email || "Former member";
  };

  const refresh = () => {
    for (const k of ["queue", "album", "albums", "photos", "tags"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const decide = useMutation({
    mutationFn: ({ p, ok }: { p: Photo; ok: boolean }) => api("POST", `/albums/${id}/photos/${p.id}/${ok ? "approve" : "reject"}`),
    onSuccess: refresh,
  });

  const items = queue.data ?? [];
  const reviewable = items.filter((p) => p.uploader_id !== user?.id);
  const bulk = async (ok: boolean) => {
    if (!ok && !(await confirm("Reject all?", `${reviewable.length} photos will be deleted. This can't be undone.`, "Reject all", true))) return;
    for (const p of reviewable) await decide.mutateAsync({ p, ok }).catch(() => {});
  };
  const twoCols = width >= 900;

  return (
    <Screen>
      <Wrap wide style={{ maxWidth: 1000 }}>
        <TopBar title="Review" subtitle={album.data?.name}
          left={<IconButton icon="arrow-back" label="Back to album" onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }))} />}
          right={reviewable.length > 1 ? <IconButton icon="ellipsis-horizontal" label="More review actions" onPress={() => setMenuOpen(true)} /> : undefined} />
      </Wrap>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <Wrap wide style={{ maxWidth: 1000 }}>
          {items.length > 0 && (
            <View style={s.head}>
              <Txt v="small" color="text2" style={{ flex: 1 }}>
                {items.length} waiting · photos not reviewed within {TTL_DAYS} days are deleted
              </Txt>
              {reviewable.length > 0 && <Button title="Approve all" kind="line" small icon="checkmark-done" onPress={() => bulk(true)} />}
            </View>
          )}
          {queue.isSuccess && items.length === 0 && (
            <Empty icon="checkmark-circle-outline" title="All caught up" body="New uploads from admins will appear here."
              action={<Button title="Back to album" kind="line" small onPress={() => router.back()} />} />
          )}
          <View style={twoCols ? s.grid : { gap: space.md }}>
            {items.map((p, index) => {
              const own = p.uploader_id === user?.id;
              const daysLeft = Math.max(0, TTL_DAYS - Math.floor((now - new Date(p.created_at).getTime()) / 86_400_000));
              return (
                <View key={p.id} style={[s.card, { backgroundColor: c.surface, borderColor: c.border }, twoCols && { width: "48.8%" }]}>
                  <View style={s.cardHead}>
                    <Avatar name={nameOf(p.uploader_id)} />
                    <View style={{ flex: 1 }}>
                      <Txt v="smallStrong" style={{ fontSize: 14 }}>{nameOf(p.uploader_id)}</Txt>
                      <Txt v="small" color="text2">{timeAgo(p.created_at)}</Txt>
                    </View>
                    <Txt v="small" color="text3">{daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}</Txt>
                  </View>
                  <Pressable accessibilityRole="imagebutton" accessibilityLabel={`View ${p.title || "photo"} full screen`} onPress={() => setViewerIndex(index)}>
                    <Image source={gridSource(p)} style={{ width: "100%", aspectRatio: Math.max(0.75, Math.min(1.8, p.width / p.height)), backgroundColor: c.surface2 }} contentFit="cover" />
                    <View style={s.zoom}><Icon name="expand-outline" size={16} color="#fff" /></View>
                  </Pressable>
                  <View style={{ padding: 14, gap: 4 }}>
                    <Txt v="bodyStrong">{p.title || "Untitled"}</Txt>
                    {p.description ? <Txt v="small" color="text2" numberOfLines={2}>{p.description}</Txt> : null}
                    {p.tags.length > 0 && <View style={s.tags}>{p.tags.map((t) => <Tag key={t} label={t} />)}</View>}
                    <View style={s.folderLine}>
                      <Icon name="folder-outline" size={16} color={c.text3} />
                      <Txt v="small" color="text2" style={{ flex: 1 }} numberOfLines={1}>{folderName(p.folder_id)}</Txt>
                      <Button title="Change" kind="text" small onPress={() => setMovingPhoto(p)} />
                    </View>
                    {own ? (
                      <View style={[s.own, { backgroundColor: c.surface2 }]}>
                        <Icon name="information-circle-outline" size={18} />
                        <Txt v="small" color="text2" style={{ flex: 1 }}>You uploaded this, so another admin needs to review it.</Txt>
                      </View>
                    ) : (
                      <View style={s.actions}>
                        <Button title="Reject" kind="line" icon="close" style={{ flex: 1 }} onPress={() => decide.mutate({ p, ok: false })} />
                        <Button title="Approve" icon="checkmark" style={{ flex: 1 }} onPress={() => decide.mutate({ p, ok: true })} />
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </Wrap>
      </ScrollView>
      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} items={[{ label: "Reject all", icon: "trash-outline", danger: true, onPress: () => bulk(false) }]} />
      <Viewer
        photos={items}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onTag={() => {}}
        actions={(p): MenuItem[] => [
          ...(p.uploader_id !== user?.id ? [
            { label: "Approve", icon: "checkmark" as const, onPress: () => { setViewerIndex(null); decide.mutate({ p, ok: true }); } },
            { label: "Reject", icon: "close" as const, danger: true, onPress: () => { setViewerIndex(null); decide.mutate({ p, ok: false }); } },
          ] : []),
          { label: "Move to folder", icon: "folder-open-outline", onPress: () => setMovingPhoto(p) },
        ]}
      />
      <FolderPicker albumId={id} photo={movingPhoto} onClose={() => setMovingPhoto(null)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm, marginBottom: space.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.lg },
  card: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  zoom: { position: "absolute", right: 10, bottom: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  folderLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, paddingHorizontal: 14 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  actions: { flexDirection: "row", gap: space.sm, marginTop: 14 },
  own: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.sm, marginTop: 14 },
});
