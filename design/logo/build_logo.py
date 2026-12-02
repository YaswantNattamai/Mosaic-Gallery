"""Builds the Mosaic logo files from one set of tile coordinates.

    backend/.venv/Scripts/python design/logo/build_logo.py

Writes SVGs (mark, app icon, horizontal logo, light + dark) and a preview page into design/logo/.
Tiles are defined on a 100x100 grid so every output stays identical.
"""

from pathlib import Path

OUT = Path(__file__).parent

INK, ACCENT, BG = "#1B1A18", "#1F6B5E", "#F8F7F4"  # pine teal
INK_D, ACCENT_D, BG_D = "#EDEBE7", "#6CC0AC", "#121110"

G = 6  # gap between tiles
W = (100 - 2 * G) / 3  # three columns
X = [0, W + G, 2 * (W + G)]
R = 5  # corner radius

# (x, y, width, height, is_accent)
# A: "Masonry M": staggered columns like the gallery grid; the lower middle column makes an M.
MARK_A = [
    (X[0], 0, W, 62, False), (X[0], 68, W, 32, False),
    (X[1], 38, W, 62, True),
    (X[2], 0, W, 32, False), (X[2], 38, W, 62, False),
]
# C: "Masonry block": three full-height columns with staggered seams, like the gallery itself.
MARK_C = [
    (X[0], 0, W, 40, False), (X[0], 46, W, 54, False),
    (X[1], 0, W, 64, False), (X[1], 70, W, 30, False),
    (X[2], 0, W, 28, True), (X[2], 34, W, 66, False),
]
# B: "Gallery grid": a plain two-column masonry block, one accent tile.
W2 = (100 - G) / 2
MARK_B = [
    (0, 0, W2, 58, False), (0, 64, W2, 36, False),
    (W2 + G, 0, W2, 36, True), (W2 + G, 42, W2, 58, False),
]


def tiles_svg(tiles, ink, accent, scale=1.0, dx=0.0, dy=0.0) -> str:
    return "".join(
        f'<rect x="{dx + x * scale:.2f}" y="{dy + y * scale:.2f}" width="{w * scale:.2f}" height="{h * scale:.2f}" '
        f'rx="{R * scale:.2f}" fill="{accent if a else ink}"/>'
        for x, y, w, h, a in tiles
    )


def mark(tiles, dark=False) -> str:
    ink, accent = (INK_D, ACCENT_D) if dark else (INK, ACCENT)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{tiles_svg(tiles, ink, accent)}</svg>'


def icon(tiles, dark=False) -> str:
    """App icon: the mark at 56% on a rounded square (the launcher applies its own mask on Android)."""
    ink, accent, bg = (INK_D, ACCENT_D, BG_D) if dark else (INK, ACCENT, BG)
    s = 1024 * 0.56 / 100
    off = (1024 - 100 * s) / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">'
            f'<rect width="1024" height="1024" rx="230" fill="{bg}"/>{tiles_svg(tiles, ink, accent, s, off, off)}</svg>')


def horizontal(tiles, dark=False) -> str:
    ink, accent = (INK_D, ACCENT_D) if dark else (INK, ACCENT)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 100">{tiles_svg(tiles, ink, accent, 0.8, 0, 10)}'
            f'<text x="104" y="71" font-family="Inter, system-ui, sans-serif" font-size="62" font-weight="600" '
            f'letter-spacing="-2.2" fill="{ink}">Mosaic</text></svg>')


def main() -> None:
    variants = {"a": MARK_A, "b": MARK_B, "c": MARK_C}
    for key, tiles in variants.items():
        for dark in (False, True):
            sfx = f"{key}{'-dark' if dark else ''}"
            (OUT / f"mosaic-mark-{sfx}.svg").write_text(mark(tiles, dark))
            (OUT / f"mosaic-icon-{sfx}.svg").write_text(icon(tiles, dark))
            (OUT / f"mosaic-logo-{sfx}.svg").write_text(horizontal(tiles, dark))

    cards = []
    for key, label in (("c", "C · Masonry block"), ("a", "A · Masonry M"), ("b", "B · Gallery grid")):
        cards.append(f"""
<section>
  <h2>{label}</h2>
  <div class="row">
    <div class="tile light"><img src="mosaic-icon-{key}.svg" width="160"></div>
    <div class="tile dark"><img src="mosaic-icon-{key}-dark.svg" width="160"></div>
    <div class="tile light small">
      <img src="mosaic-icon-{key}.svg" width="56"><img src="mosaic-icon-{key}.svg" width="32"><img src="mosaic-mark-{key}.svg" width="16">
    </div>
  </div>
  <div class="row">
    <div class="tile light wide"><img src="mosaic-logo-{key}.svg" height="56"></div>
    <div class="tile dark wide"><img src="mosaic-logo-{key}-dark.svg" height="56"></div>
  </div>
</section>""")
    (OUT / "preview.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>Mosaic logo</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@600&display=swap" rel="stylesheet">
<style>
body {{ margin: 0; padding: 32px; background: #E7E4DF; font-family: Inter, system-ui, sans-serif; color: #1B1A18; }}
section {{ margin-bottom: 40px; }} h2 {{ font-size: 15px; font-weight: 600; margin: 0 0 12px; }}
.row {{ display: flex; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }}
.tile {{ border-radius: 16px; padding: 24px; display: flex; align-items: center; justify-content: center; gap: 20px; }}
.light {{ background: {BG}; }} .dark {{ background: {BG_D}; }} .wide {{ min-width: 360px; }}
</style>
<body>{''.join(cards)}</body>""")
    print("written to", OUT)


if __name__ == "__main__":
    main()


# --- App icon PNGs (needs Pillow): backend/.venv/Scripts/python design/logo/build_logo.py --png ---------
def _png(path: Path, size: int, mark_frac: float, bg: str | None, ink: str, accent: str, rounded: float = 0) -> None:
    from PIL import Image, ImageDraw

    ss = 4  # draw 4x larger, then downscale, for smooth edges
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * rounded), fill=bg)
    k = S * mark_frac / 100
    off = (S - 100 * k) / 2
    for x, y, w, h, a in MARK_B:
        d.rounded_rectangle([off + x * k, off + y * k, off + (x + w) * k, off + (y + h) * k], radius=R * k, fill=accent if a else ink)
    img.resize((size, size), Image.LANCZOS).save(path)


def build_pngs(assets: Path) -> None:
    # Launcher icon (full square: Android and iOS apply their own masks).
    _png(assets / "icon.png", 1024, 0.56, BG_D, INK_D, ACCENT_D)
    # Android adaptive icon: the mark must fit inside the centre safe circle (66% of the canvas).
    _png(assets / "android-icon-foreground.png", 1024, 0.44, None, INK_D, ACCENT_D)
    _png(assets / "android-icon-background.png", 1024, 0.0, BG_D, BG_D, BG_D)
    _png(assets / "android-icon-monochrome.png", 1024, 0.44, None, "#FFFFFF", "#FFFFFF")  # themed icons (Android 13+)
    # Splash (expo-splash-screen): dark tiles on the light background, light tiles on the dark one.
    _png(assets / "splash-icon.png", 1024, 0.9, None, INK, ACCENT)
    _png(assets / "splash-icon-dark.png", 1024, 0.9, None, INK_D, ACCENT_D)
    _png(assets / "favicon.png", 48, 0.62, BG_D, INK_D, ACCENT_D, rounded=0.225)


if __name__ == "__main__" and "--png" in __import__("sys").argv:
    build_pngs(OUT.parents[1] / "app" / "assets")
    print("app icons written")
