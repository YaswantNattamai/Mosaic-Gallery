import { useState } from "react";
import { View } from "react-native";

import { space } from "../theme/tokens";
import { Field } from "./Field";
import { Sheet } from "./Sheet";
import { TagField } from "./TagField";
import { Button, Label, Txt } from "./ui";

export type PhotoDetails = { title: string; description: string; tags: string[] };

/** "Edit details" for one photo: title, description, tags. Used by online and offline albums. */
export function EditDetailsSheet({ photo, known, onSave, onClose }: {
  photo: PhotoDetails | null; // null = closed
  known: string[];
  onSave: (d: PhotoDetails) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!photo} onClose={onClose} title="Edit details">
      {/* Remount per photo so the form starts from that photo's details. */}
      {photo && <Form key={JSON.stringify(photo)} photo={photo} known={known} onSave={onSave} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ photo, known, onSave, onClose }: { photo: PhotoDetails; known: string[]; onSave: (d: PhotoDetails) => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState(photo.title);
  const [description, setDescription] = useState(photo.description);
  const [tags, setTags] = useState(photo.tags);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave({ title: title.trim(), description: description.trim(), tags });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: space.lg }}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Untitled" maxLength={200} />
      <View style={{ gap: 6 }}>
        <Label>Tags</Label>
        <TagField tags={tags} onChange={setTags} known={known} />
      </View>
      <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" maxLength={5000} multiline
        style={{ height: 96, paddingTop: 12, textAlignVertical: "top" }} />
      {error && <Txt v="small" color="danger">{error}</Txt>}
      <Button title="Save" onPress={save} loading={saving} disabled={saving} block />
    </View>
  );
}
