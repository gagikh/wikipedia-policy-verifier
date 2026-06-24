"""Regenerate the extension toolbar icons: python generate_icons.py

Renders a Wikipedia-blue rounded tile with a white serif "W", matching the in-app
logo. Each icon is drawn at 4x and downscaled with LANCZOS for clean anti-aliasing.
"""
import os
from PIL import Image, ImageDraw, ImageFont

BG = (43, 108, 176, 255)        # Wikipedia blue (#2b6cb0)
LETTER = (255, 255, 255, 255)   # white W
SUPERSAMPLE = 4

# Prefer a bold serif to match the in-app "W" mark (Georgia/Times); fall back to
# whatever bold/serif TrueType is available, then to Pillow's bundled font.
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\georgiab.ttf",
    r"C:\Windows\Fonts\georgia.ttf",
    r"C:\Windows\Fonts\timesbd.ttf",
    r"C:\Windows\Fonts\times.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/Library/Fonts/Georgia.ttf",
]


def load_font(px):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, px)
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf", px)
    except OSError:
        return ImageFont.load_default()


def make_icon(size):
    s = size * SUPERSAMPLE
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    radius = round(s * 0.20)
    draw.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=BG)

    font = load_font(round(s * 0.74))
    # anchor="mm" centers the glyph on the point by its bounding box; nudge up
    # slightly so the serif baseline sits visually centered.
    draw.text((s / 2, s / 2 - s * 0.04), "W", font=font, fill=LETTER, anchor="mm")

    return img.resize((size, size), Image.LANCZOS)


os.makedirs("icons", exist_ok=True)
for sz in [16, 48, 128]:
    path = f"icons/icon{sz}.png"
    make_icon(sz).save(path)
    print(f"Created {path}")

print("Done. Icons ready.")
