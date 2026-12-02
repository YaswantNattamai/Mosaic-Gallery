import { useState } from "react";
import { View } from "react-native";

import { space } from "../theme/tokens";
import { Field } from "./Field";
import { Sheet } from "./Sheet";
import { Button, Txt } from "./ui";

export type FolderNameRequest = { mode: "create" | "rename"; parentLabel: string | null; initial: string };

/** Ask for a folder name: "New folder" (optionally inside another folder) or "Rename folder". */
export function FolderNameSheet({ request, onSubmit, onClose }: {
  request: FolderNameRequest | null; // null = closed
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!request} onClose={onClose} title={request?.mode === "rename" ? "Rename folder" : "New folder"}>
      {request && <Form key={JSON.stringify(request)} request={request} onSubmit={onSubmit} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ request, onSubmit, onClose }: { request: FolderNameRequest; onSubmit: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(request.initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.md }}>
      {request.mode === "create" && (
        <Txt v="small" color="text2">{request.parentLabel ? `Inside “${request.parentLabel}”.` : "At the top level of the album."} Folders can go 3 levels deep.</Txt>
      )}
      <Field value={name} onChangeText={setName} placeholder="e.g. Day 1" maxLength={100} autoFocus onSubmitEditing={save} accessibilityLabel="Folder name" error={error} />
      <Button title={request.mode === "rename" ? "Save" : "Create folder"} block loading={busy} disabled={busy || !name.trim() || name.trim() === request.initial} onPress={save} />
    </View>
  );
}
