// Design tokens: same values as design/prototype.html. Change colours here, not in screens.

export type Palette = {
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  ink: string; // primary buttons
  onInk: string;
  accent: string; // the one restrained accent (pine teal): status, focus, active
  accentSoft: string;
  onAccent: string; // text on an accent background (badges)
  danger: string;
  dangerSoft: string;
  scrim: string;
};

export const light: Palette = {
  bg: "#F8F7F4",
  surface: "#FFFFFF",
  surface2: "#F1EFEB",
  surface3: "#E7E4DF",
  border: "#E3E0DA",
  text: "#1B1A18",
  text2: "#5C5852",
  text3: "#8A857E",
  ink: "#1B1A18",
  onInk: "#FFFFFF",
  accent: "#1F6B5E",
  accentSoft: "#DDEDE8",
  onAccent: "#FFFFFF",
  danger: "#B42318",
  dangerSoft: "#FBEAE8",
  scrim: "rgba(18,16,14,0.42)",
};

export const dark: Palette = {
  bg: "#121110",
  surface: "#1A1918",
  surface2: "#232220",
  surface3: "#2D2B28",
  border: "#2E2C29",
  text: "#EDEBE7",
  text2: "#ABA69E",
  text3: "#7C776F",
  ink: "#EDEBE7",
  onInk: "#141312",
  accent: "#6CC0AC",
  accentSoft: "#16302A",
  onAccent: "#0F1F1B",
  danger: "#F0877D",
  dangerSoft: "#3A1C19",
  scrim: "rgba(0,0,0,0.6)",
};

export const radius = { sm: 8, md: 12, lg: 18, photo: 6, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

export const type = {
  title: { fontFamily: font.semibold, fontSize: 20, letterSpacing: -0.4 },
  heading: { fontFamily: font.semibold, fontSize: 17, letterSpacing: -0.2 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 15.5, letterSpacing: -0.15 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: font.medium, fontSize: 13 },
  label: { fontFamily: font.semibold, fontSize: 12, letterSpacing: 0.7, textTransform: "uppercase" as const },
  button: { fontFamily: font.semibold, fontSize: 14 },
} as const;
