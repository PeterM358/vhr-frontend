"""Android-only cluster bubbles: white disc + V + count. Transparent PNG."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/assets/map-pins/clusters-android"
LOGO = ROOT / "src/assets/map-pins/cluster_veversal.png"
GEN = ROOT / "src/components/maps/androidClusterBubbleImages.generated.js"

SIZE = 192
PRIMARY = (15, 76, 129, 255)
ACCENT = (63, 169, 245, 255)
WHITE = (255, 255, 255, 255)


def labels():
    items = [str(i) for i in range(1, 251)]
    items.extend(["300", "400", "500", "750", "999", "999+"])
    return items


def file_name(label: str) -> str:
    return "999p.png" if label == "999+" else f"{label}.png"


def load_font(size: int):
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def draw_one(label: str, logo: Image.Image) -> None:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cx, cy = SIZE / 2, SIZE / 2 + 6
    r = 68
    bbox = [cx - r, cy - r, cx + r, cy + r]
    draw.ellipse(bbox, fill=WHITE, outline=PRIMARY, width=8)

    logo_size = 86
    logo_resized = logo.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    img.alpha_composite(
        logo_resized,
        (int(cx - logo_size / 2), int(cy - logo_size / 2)),
    )

    badge_r = 28 if len(label) >= 3 else 24
    bx, by = SIZE - 36, 36
    draw.ellipse(
        [bx - badge_r, by - badge_r, bx + badge_r, by + badge_r],
        fill=ACCENT,
        outline=WHITE,
        width=6,
    )
    font_size = 22 if len(label) >= 4 else 26 if len(label) == 3 else 28
    font = load_font(font_size)
    draw.text((bx, by), label, font=font, fill=WHITE, anchor="mm")
    img.save(OUT / file_name(label), "PNG")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    logo = Image.open(LOGO).convert("RGBA")
    all_labels = labels()
    for label in all_labels:
        draw_one(label, logo)

    requires = "\n".join(
        f"  '{label}': require('../../assets/map-pins/clusters-android/{file_name(label)}'),"
        for label in all_labels
    )
    GEN.write_text(
        f"""/** Auto-generated Android cluster bubbles — do not edit. */
/* eslint-disable */
const ANDROID_CLUSTER_BUBBLES = {{
{requires}
}};

export function resolveAndroidClusterBubbleImage(count) {{
  const n = Math.max(1, Math.floor(Number(count) || 1));
  if (n > 999) return ANDROID_CLUSTER_BUBBLES['999+'];
  if (ANDROID_CLUSTER_BUBBLES[String(n)]) return ANDROID_CLUSTER_BUBBLES[String(n)];
  if (n >= 750) return ANDROID_CLUSTER_BUBBLES['999'];
  if (n >= 500) return ANDROID_CLUSTER_BUBBLES['500'];
  if (n >= 400) return ANDROID_CLUSTER_BUBBLES['400'];
  if (n >= 300) return ANDROID_CLUSTER_BUBBLES['300'];
  if (n > 250) return ANDROID_CLUSTER_BUBBLES['250'];
  return ANDROID_CLUSTER_BUBBLES['1'];
}}

export default ANDROID_CLUSTER_BUBBLES;
""",
        encoding="utf-8",
    )
    print(f"wrote {len(all_labels)} android cluster PNGs")


if __name__ == "__main__":
    main()
