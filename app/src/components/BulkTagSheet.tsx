import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Sheet } from "./Sheet";
import { TagField } from "./TagField";
import { Button, Icon, IconButton, Label, Txt } from "./ui";

/**
 * Tags for several selected photos at once: add new tags to all of them,
 * or remove a tag from every selected photo that has it.
 */
export function BulkTagSheet({ open, selectedTags, known, onApply, onClose }: {
  open: boolean;
  selectedTags: string[][]; // the tags of each selected photo
  known: string[];
  onApply: (add: string[], remove: string[]) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={`Tags for ${selectedTags.length} ${selectedTags.length === 1 ? "photo" : "photos"}`}>
      {open && <Form selectedTags={selectedTags} known={known} onApply={onApply} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ selectedTags, known, onApply, onClose }: { selectedTags: string[][]; known: string[]; onApply: (add: string[], remove: string[]) => Promise<void>; onClose: () => void }) {
  const { c } = useTheme();
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = new Map<string, number>();
  for (const tags of selectedTags) for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const current = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const n = selectedTags.length;

  const apply = async () => {
    setSaving(true);
    setError(null);
    try {
      await onApply(add, remove);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const changes = add.length + remove.length;
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 6 }}>
        <Label>Add to all selected</Label>
        <TagField tags={add} onChange={(t) => { setAdd(t); setRemove(remove.filter((x) => !t.includes(x))); }} known={known} label="Tag to add" />
      </View>
      {current.length > 0 && (
        <View style={{ gap: 6 }}>
          <Label>Already on these photos</Label>
          {current.map(([tag, count]) => {
            const removing = remove.includes(tag);
            return (
              <View key={tag} style={[s.row, { borderBottomColor: c.border }]}>
                <Icon name="pricetag-outline" size={16} color={removing ? c.text3 : c.text2} />
                <Txt style={[{ flex: 1 }, removing && { textDecorationLine: "line-through", color: c.text3 }]}>{tag}</Txt>
                <Txt v="small" color="text3">{count === n ? "all" : `${count} of ${n}`}</Txt>
                {removing
                  ? <Button title="Undo" kind="text" small onPress={() => setRemove(remove.filter((x) => x !== tag))} />
                  : <IconButton icon="close" size={18} label={`Remove ${tag} from the selected photos`} onPress={() => { setRemove([...remove, tag]); setAdd(add.filter((x) => x !== tag)); }} />}
              </View>
            );
          })}
        </View>
      )}
      {error && <Txt v="small" color="danger">{error}</Txt>}
      <Button title={changes ? "Save tags" : "No changes yet"} onPress={apply} loading={saving} disabled={saving || !changes} block />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
});
