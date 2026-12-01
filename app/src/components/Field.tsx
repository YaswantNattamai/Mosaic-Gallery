import { useState } from "react";
import { StyleSheet, TextInput, TextInputProps, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { font, radius } from "../theme/tokens";
import { Txt } from "./ui";

export function Field({ label, error, style, ...rest }: TextInputProps & { label?: string; error?: string | null }) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt v="smallStrong" color="text2">{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.text3}
        {...rest}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        style={[
          s.input,
          { color: c.text, backgroundColor: focused ? c.surface : c.surface2, borderColor: error ? c.danger : focused ? c.border : "transparent" },
          style,
        ]}
      />
      {error ? <Txt v="small" color="danger">{error}</Txt> : null}
    </View>
  );
}

const s = StyleSheet.create({
  input: { height: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14, fontFamily: font.regular, fontSize: 16 },
});
