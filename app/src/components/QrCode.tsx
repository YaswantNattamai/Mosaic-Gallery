import makeQr from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";

/**
 * A QR code drawn with plain views (no SVG library needed). Runs of dark modules in a row are
 * merged into one bar, so a typical invite link is a few hundred views, not thousands.
 * Always black on white with a quiet zone, so phone cameras read it in light and dark mode.
 */
export function QrCode({ value, size = 200 }: { value: string; size?: number }) {
  const { count, bars } = useMemo(() => {
    const qr = makeQr(0, "M"); // 0 = smallest version that fits
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const out: { r: number; c: number; len: number }[] = [];
    for (let r = 0; r < n; r++) {
      let start = -1;
      for (let c = 0; c <= n; c++) {
        const dark = c < n && qr.isDark(r, c);
        if (dark && start < 0) start = c;
        if (!dark && start >= 0) { out.push({ r, c: start, len: c - start }); start = -1; }
      }
    }
    return { count: n, bars: out };
  }, [value]);

  const quiet = 4; // modules of white border, as the QR spec asks
  const cell = size / (count + quiet * 2);
  return (
    <View style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 8 }} accessibilityRole="image" accessibilityLabel="QR code for the invite link">
      {bars.map((b, i) => (
        <View key={i} style={{ position: "absolute", left: (b.c + quiet) * cell, top: (b.r + quiet) * cell, width: b.len * cell + 0.5, height: cell + 0.5, backgroundColor: "#000" }} />
      ))}
    </View>
  );
}
