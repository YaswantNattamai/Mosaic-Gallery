import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Field } from "./Field";
import { Sheet } from "./Sheet";
import { Button, Icon, Txt } from "./ui";

const REASONS = [
  ["sexual", "Nudity or sexual content"],
  ["violence", "Violence or threats"],
  ["harassment", "Harassment or bullying"],
  ["hate", "Hate speech"],
  ["illegal", "Something illegal"],
  ["spam", "Spam or scam"],
  ["other", "Something else"],
] as const;
type Reason = (typeof REASONS)[number][0];

export type ReportTarget = { albumId: string; photoId?: string; userId?: string; label: string };

/**
 * Report a photo or a person to the people who run Mosaic (Google Play rules for shared content).
 * Goes to us, not to the album's creator, since the creator might be the problem.
 */
export function ReportSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  return (
    <Sheet open={!!target} onClose={onClose} title={target?.photoId ? "Report photo" : "Report person"}>
      {target && <Form key={`${target.photoId ?? ""}${target.userId ?? ""}`} target={target} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { c } = useTheme();
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api("POST", `/albums/${target.albumId}/reports`, {
        body: { reason, note: note.trim(), ...(target.photoId ? { photo_id: target.photoId } : { user_id: target.userId }) },
      });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <View style={{ gap: space.lg, alignItems: "center", paddingVertical: space.md }}>
        <Icon name="checkmark-circle-outline" size={40} color={c.accent} />
        <Txt v="bodyStrong" style={{ textAlign: "center" }}>Thanks for telling us</Txt>
        <Txt v="small" color="text2" style={{ textAlign: "center", maxWidth: 340 }}>
          We&apos;ll look at it and remove anything that breaks the rules. If someone is in danger, contact local emergency services.
        </Txt>
        <Button title="Done" kind="line" onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <Txt v="small" color="text2">
        {target.photoId ? `What's wrong with “${target.label}”?` : `What's the problem with ${target.label}?`} Reports go to the Mosaic team, not to the album&apos;s members.
      </Txt>
      <View accessibilityRole="radiogroup" style={{ marginHorizontal: -8 }}>
        {REASONS.map(([value, label]) => {
          const on = reason === value;
          return (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setReason(value)}
              style={({ pressed }) => [s.row, (pressed || on) && { backgroundColor: c.surface2 }]}>
              <Icon name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? c.accent : c.text3} />
              <Txt style={{ flex: 1 }}>{label}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Field label="Anything else? (optional)" value={note} onChangeText={setNote} maxLength={1000} multiline placeholder="Details that help us understand"
        style={{ height: 80, paddingTop: 12, textAlignVertical: "top" }} />
      {error && <Txt v="small" color="danger">{error}</Txt>}
      <Button title="Send report" block loading={busy} disabled={!reason || busy} onPress={send} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, height: 44, paddingHorizontal: 8, borderRadius: radius.sm },
});
