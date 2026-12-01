import { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Txt } from "./ui";

/** Bottom sheet on phones, centred dialog on wide screens. */
export function Sheet({ open, onClose, title, right, children }: { open: boolean; onClose: () => void; title?: string; right?: ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 700;
  return (
    <Modal visible={open} transparent animationType={wide ? "fade" : "slide"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[StyleSheet.absoluteFill, wide && { alignItems: "center", justifyContent: "center" }]}>
        <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose} />
        <View
          style={[
            { backgroundColor: c.surface },
            wide
              ? { width: 440, maxHeight: "80%", borderRadius: radius.lg }
              : { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "86%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
          ]}
        >
          {!wide && <View style={[s.grab, { backgroundColor: c.surface3 }]} />}
          <ScrollView contentContainerStyle={{ padding: space.xl, paddingTop: wide ? space.xl : space.sm, paddingBottom: space.xl + (wide ? 0 : insets.bottom) }}>
            {title ? (
              <View style={s.head}>
                <Txt v="heading" style={{ fontSize: 18 }}>{title}</Txt>
                {right}
              </View>
            ) : null}
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginTop: 8, marginBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space.lg },
});
