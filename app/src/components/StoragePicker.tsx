import { View } from "react-native";

import { GB } from "../lib/plans";
import { Chip, Txt } from "./ui";

/** Premium storage sizes (fixed steps from GET /plans). Sizes smaller than `usedBytes` can't be picked. */
export function StoragePicker({ steps, value, onChange, usedBytes = 0 }: { steps: number[]; value: number; onChange: (gb: number) => void; usedBytes?: number }) {
  const tooSmall = steps.filter((gb) => gb * GB < usedBytes);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Storage size">
        {steps.map((gb) => (
          <View key={gb} style={tooSmall.includes(gb) ? { opacity: 0.35 } : undefined} pointerEvents={tooSmall.includes(gb) ? "none" : "auto"}>
            <Chip label={`${gb} GB`} on={gb === value} onPress={() => onChange(gb)} />
          </View>
        ))}
      </View>
      {tooSmall.length > 0 && <Txt v="small" color="text3">Sizes smaller than what the photos already use aren&apos;t available.</Txt>}
    </View>
  );
}
