import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import type { Folder, Photo } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius } from "../theme/tokens";
import { Sheet } from "./Sheet";
import { Icon, Txt } from "./ui";

/** Folders in tree order (parents first, children indented under them). */
export function folderTree(folders: Folder[]): Folder[] {
  const out: Folder[] = [];
  const walk = (parent: string | null) =>
    folders.filter((f) => f.parent_id === parent).sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => { out.push(f); walk(f.id); });
  walk(null);
  return out;
}

/** "Move to folder" for one photo. Creator and admins only (the API enforces it). */
export function FolderPicker({ albumId, photo, onClose, onMoved }: { albumId: string; photo: Photo | null; onClose: () => void; onMoved?: (p: Photo) => void }) {
  const qc = useQueryClient();
  const folders = useQuery({ queryKey: ["folders", albumId], queryFn: () => api<Folder[]>("GET", `/albums/${albumId}/folders`), enabled: !!photo });
  const move = useMutation({
    mutationFn: (folderId: string | null) =>
      api<Photo>("PATCH", `/albums/${albumId}/photos/${photo!.id}`, { body: folderId ? { folder_id: folderId } : { move_to_root: true } }),
    onSuccess: (p) => {
      for (const k of ["photos", "queue"]) qc.invalidateQueries({ queryKey: [k] });
      onMoved?.(p);
      onClose();
    },
  });

  const current = photo?.folder_id ?? null;
  const pick = (folderId: string | null) => (folderId === current ? onClose() : move.mutate(folderId));

  return (
    <Sheet open={!!photo} onClose={onClose} title="Move to folder">
      <View style={{ marginHorizontal: -8 }}>
        <FolderRow label="No folder" icon="images-outline" on={current === null} disabled={move.isPending} onPress={() => pick(null)} />
        {folderTree(folders.data ?? []).map((f) => (
          <FolderRow key={f.id} label={f.name} icon="folder-outline" depth={f.depth - 1} on={current === f.id} disabled={move.isPending} onPress={() => pick(f.id)} />
        ))}
      </View>
      {folders.data?.length === 0 && <Txt v="small" color="text2" style={{ marginTop: 8 }}>This album has no folders yet.</Txt>}
      {move.isError && <Txt v="small" color="danger" style={{ marginTop: 8 }}>{move.error.message}</Txt>}
    </Sheet>
  );
}

function FolderRow({ label, icon, depth = 0, on, disabled, onPress }: { label: string; icon: "images-outline" | "folder-outline"; depth?: number; on: boolean; disabled: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.row, { paddingLeft: 10 + depth * 20 }, (pressed || on) && { backgroundColor: c.surface2 }]}
    >
      <Icon name={icon} size={19} color={c.text2} />
      <Txt style={{ flex: 1, fontSize: 15 }}>{label}</Txt>
      {on && <Icon name="checkmark" color={c.accent} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { height: 46, paddingRight: 10, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 12 },
});
