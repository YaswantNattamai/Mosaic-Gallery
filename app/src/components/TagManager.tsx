import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";

import { confirm } from "../lib/confirm";
import { normalizeTag } from "../lib/upload";
import { useTheme } from "../theme/ThemeProvider";
import { font, radius, space } from "../theme/tokens";
import { Menu } from "./Menu";
import { Sheet } from "./Sheet";
import { Button, Chip, Empty, Icon, IconButton, Label, Txt } from "./ui";

export type TagRow = { name: string; count: number };

/**
 * Every tag in an album with how many photos use it. Per tag: show its photos, merge it into
 * another tag, or remove it from every photo. After a merge, "Review these photos" opens the album
 * filtered to the merged tag, so each photo can be checked and edited one by one.
 * Used by online albums (creator/admins) and offline albums.
 */
export function TagManager({ tags, loading, onOpen, onMerge, onRemove }: {
  tags: TagRow[];
  loading?: boolean;
  onOpen: (tag: string) => void;
  onMerge: (source: string, target: string) => Promise<void>;
  onRemove: (tag: string) => Promise<void>;
}) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [menuFor, setMenuFor] = useState<TagRow | null>(null);
  const [merging, setMerging] = useState<TagRow | null>(null);
  const [done, setDone] = useState<{ text: string; tag: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const needle = normalizeTag(q);
  const shown = needle ? tags.filter((t) => t.name.includes(needle)) : tags;

  const remove = async (t: TagRow) => {
    const n = t.count === 1 ? "1 photo" : `${t.count} photos`;
    if (!(await confirm(`Remove “${t.name}”?`, `The tag comes off ${n}. The photos themselves stay.`, "Remove tag", true))) return;
    setError(null);
    try {
      await onRemove(t.name);
      setDone({ text: `Removed “${t.name}” from ${n}`, tag: null });
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <View style={{ gap: space.lg }}>
      {done && (
        <View style={[s.notice, { backgroundColor: c.accentSoft }]}>
          <Icon name="checkmark-circle-outline" size={18} color={c.accent} />
          <Txt v="small" style={{ flex: 1 }}>{done.text}</Txt>
          {done.tag && <Button title="Review these photos" kind="text" small onPress={() => onOpen(done.tag!)} />}
          <IconButton icon="close" size={16} label="Dismiss" onPress={() => setDone(null)} />
        </View>
      )}
      <Txt v="small" color="text2">Tap a tag to see its photos, merge it into another tag (e.g. “rahul k” into “rahul”), or remove it from every photo.</Txt>
      {tags.length > 8 && (
        <View style={[s.search, { backgroundColor: c.surface2 }]}>
          <Icon name="search-outline" size={19} color={c.text3} />
          <TextInput value={q} onChangeText={setQ} placeholder="Find a tag" placeholderTextColor={c.text3} autoCapitalize="none" style={[s.input, { color: c.text }]} accessibilityLabel="Find a tag" />
        </View>
      )}
      {error && <Txt v="small" color="danger">{error}</Txt>}
      {!loading && tags.length === 0 ? (
        <Empty icon="pricetags-outline" title="No tags yet" body="Tags added to photos show up here." />
      ) : (
        <View>
          <Label style={{ marginBottom: space.xs }}>{tags.length === 1 ? "1 tag" : `${tags.length} tags`}</Label>
          {shown.map((t) => (
            <Pressable key={t.name} onPress={() => setMenuFor(t)} accessibilityRole="button" accessibilityLabel={`${t.name}, ${t.count === 1 ? "1 photo" : `${t.count} photos`}. Options`}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.row, { borderBottomColor: c.border }, (pressed || hovered) && { backgroundColor: c.surface2 }]}>
              <Icon name="pricetag-outline" size={17} color={c.text2} />
              <Txt style={{ flex: 1 }} numberOfLines={1}>{t.name}</Txt>
              <Txt v="small" color="text3">{t.count === 1 ? "1 photo" : `${t.count} photos`}</Txt>
              <Icon name="ellipsis-horizontal" size={18} color={c.text3} />
            </Pressable>
          ))}
        </View>
      )}

      <Menu open={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.name}
        items={menuFor ? [
          { label: "Show these photos", icon: "images-outline", onPress: () => onOpen(menuFor.name) },
          { label: "Merge into another tag", icon: "git-merge-outline", onPress: () => setMerging(menuFor) },
          { label: "Remove from all photos", icon: "trash-outline", danger: true, onPress: () => remove(menuFor) },
        ] : []} />
      <MergeSheet key={merging?.name ?? "none"} source={merging} tags={tags} onClose={() => setMerging(null)}
        onMerge={async (target) => {
          await onMerge(merging!.name, target);
          setDone({ text: `Merged “${merging!.name}” into “${target}”`, tag: target });
        }} />
    </View>
  );
}

function MergeSheet({ source, tags, onMerge, onClose }: { source: TagRow | null; tags: TagRow[]; onMerge: (target: string) => Promise<void>; onClose: () => void }) {
  const { c } = useTheme();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = normalizeTag(target);
  const others = tags.filter((x) => x.name !== source?.name && (!t || x.name.includes(t))).slice(0, 12);
  const go = async () => {
    if (!t || t === source?.name) return;
    setBusy(true);
    setError(null);
    try { await onMerge(t); onClose(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Sheet open={!!source} onClose={onClose} title={`Merge “${source?.name ?? ""}”`}>
      <View style={{ gap: space.md }}>
        <Txt v="small" color="text2">Every photo tagged “{source?.name}” gets the tag you pick instead. Pick an existing tag, or type a new name to rename it.</Txt>
        <View style={[s.search, { backgroundColor: c.surface2 }]}>
          <TextInput value={target} onChangeText={setTarget} placeholder="Merge into…" placeholderTextColor={c.text3} autoCapitalize="none" autoFocus
            onSubmitEditing={go} style={[s.input, { color: c.text, paddingLeft: 6 }]} accessibilityLabel="Tag to merge into" />
        </View>
        {others.length > 0 && (
          <ScrollView horizontal={false} style={{ maxHeight: 160 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {others.map((x) => <Chip key={x.name} label={x.name} count={x.count} small on={x.name === t} onPress={() => setTarget(x.name)} />)}
            </View>
          </ScrollView>
        )}
        {error && <Txt v="small" color="danger">{error}</Txt>}
        <Button title={t && t !== source?.name ? `Merge into “${t}”` : "Pick a tag"} block loading={busy} disabled={busy || !t || t === source?.name} onPress={go} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 8, marginHorizontal: -8, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
  search: { height: 42, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", paddingLeft: 12, gap: 6 },
  input: { flex: 1, minWidth: 0, height: 42, fontFamily: font.regular, fontSize: 15, outlineStyle: "none" } as object,
  notice: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingLeft: 14, paddingRight: 4, borderRadius: radius.md, flexWrap: "wrap" },
});
