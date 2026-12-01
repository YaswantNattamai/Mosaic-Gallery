import { StyleSheet, TextInput, View } from "react-native";
import { useState } from "react";

import { normalizeTag } from "../lib/upload";
import { useTheme } from "../theme/ThemeProvider";
import { font, radius } from "../theme/tokens";
import { Chip } from "./ui";

/**
 * Free-form tags: type and press Enter or comma. Suggests tags already used in the album.
 * Tags are normalized the same way the server does it (lowercase, single spaces).
 */
export function TagField({ tags, onChange, known, placeholder = "e.g. goa trip, rahul", label = "Add a tag" }: {
  tags: string[];
  onChange: (tags: string[]) => void;
  known: string[];
  placeholder?: string;
  label?: string;
}) {
  const { c } = useTheme();
  const [input, setInput] = useState("");
  const add = (raw: string) => {
    const t = normalizeTag(raw);
    if (t && !tags.includes(t) && tags.length < 50) onChange([...tags, t]);
    setInput("");
  };
  const needle = normalizeTag(input);
  const suggestions = needle ? known.filter((n) => n.startsWith(needle) && !tags.includes(n)).slice(0, 6) : [];
  return (
    <View style={{ gap: 6 }}>
      <View style={[s.box, { backgroundColor: c.surface2 }]}>
        {tags.map((t) => <Chip key={t} label={t} small on icon="close" onPress={() => onChange(tags.filter((x) => x !== t))} />)}
        <TextInput
          value={input}
          onChangeText={(v) => (/[,\n]$/.test(v) ? add(v.slice(0, -1)) : setInput(v))}
          onSubmitEditing={() => add(input)}
          onBlur={() => input.trim() && add(input)}
          submitBehavior="submit"
          placeholder={tags.length ? "Add another" : placeholder}
          placeholderTextColor={c.text3}
          autoCapitalize="none"
          style={[s.input, { color: c.text }]}
          accessibilityLabel={label}
        />
      </View>
      {suggestions.length > 0 && <View style={s.row}>{suggestions.map((n) => <Chip key={n} label={n} small onPress={() => add(n)} />)}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 8, borderRadius: radius.md, minHeight: 48 },
  input: { flexGrow: 1, minWidth: 120, height: 32, fontFamily: font.regular, fontSize: 15, paddingHorizontal: 6, outlineStyle: "none" } as object,
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
