#!/usr/bin/env python3
"""Generate 1:1 AURA 素白医美 porcelain sibling icon for GPT 额度管家."""

import math
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path("/Users/ovo/Desktop/ANT/gpt-quota-board")
ASSETS = ROOT / "assets"
RSVG_BIN = "/Users/ovo/.local/bin/rsvg-convert"
MED_ICNS = Path("/Users/ovo/Desktop/AURA 素白医美.app/Contents/Resources/AppIcon.icns")
GEMINI_ICNS = Path("/Users/ovo/Desktop/Gemini 4 额度看板.app/Contents/Resources/AppIcon.icns")

ICONSET_SPECS = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]


def squircle_path(cx: float, cy: float, half_size: float, n: float = 5.0, steps: int = 280) -> str:
    pts = []
    exp = 2.0 / n
    for i in range(steps):
        t = 2.0 * math.pi * i / steps
        ct = math.cos(t)
        st = math.sin(t)
        x = cx + half_size * (1 if ct >= 0 else -1) * (abs(ct) ** exp)
        y = cy + half_size * (1 if st >= 0 else -1) * (abs(st) ** exp)
        cmd = "M" if i == 0 else "L"
        pts.append(f"{cmd}{x:.2f},{y:.2f}")
    pts.append("Z")
    return " ".join(pts)


def arc_pt(cx: float, cy: float, r: float, deg: float) -> tuple[float, float]:
    rad = math.radians(deg)
    return cx + r * math.cos(rad), cy + r * math.sin(rad)


def arc_segment(cx: float, cy: float, r: float, start_deg: float, end_deg: float, color: str, width: float = 28.0) -> str:
    sx, sy = arc_pt(cx, cy, r, start_deg)
    ex, ey = arc_pt(cx, cy, r, end_deg)
    return (
        f'<path d="M {sx:.2f},{sy:.2f} A {r:.1f},{r:.1f} 0 0,1 {ex:.2f},{ey:.2f}" '
        f'fill="none" stroke="{color}" stroke-width="{width:.1f}" stroke-linecap="round"/>'
    )


def build_glyph_body() -> str:
    cx, cy, r = 512.0, 512.0, 206.0
    gap = 19.0
    # 4-segment rotation quota ring representing 4 GPT accounts
    # Top-right & bottom-left in crisp charcoal (#1D1D1F); other 2 in titanium gray (#86868B)
    segs = [
        arc_segment(cx, cy, r, -90 + gap, 0 - gap, "#1D1D1F", 28),
        arc_segment(cx, cy, r, 0 + gap, 90 - gap, "#86868B", 28),
        arc_segment(cx, cy, r, 90 + gap, 180 - gap, "#1D1D1F", 28),
        arc_segment(cx, cy, r, 180 + gap, 270 - gap, "#86868B", 28),
    ]

    # Signature Apple sapphire pearl dot anchored in top-right arc gap (-45°)
    bx, by = arc_pt(cx, cy, r, -45)

    # Central minimalist dual-relay switch glyph (symbolizing smooth failover switching)
    center_glyph = """    <!-- Minimalist Bidirectional Switch Relay -->
    <g fill="none" stroke="#1D1D1F" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 432,474 L 586,474 L 542,430"/>
      <path d="M 592,550 L 438,550 L 482,594"/>
    </g>"""

    return (
        "    <!-- 4-Account Porcelain Rotation Ring -->\n    "
        + "\n    ".join(segs)
        + "\n"
        + center_glyph
        + f'\n    <!-- Signature Apple Sapphire Blue Pearl Dot -->\n'
        + f'    <circle cx="{bx:.1f}" cy="{by:.1f}" r="27" fill="#0071E3" stroke="#FBFBFD" stroke-width="10"/>'
    )


def build_app_icns_svg() -> str:
    card_path = squircle_path(512, 512, 482, n=5.0)
    scale = 964.0 / 836.0
    glyph = build_glyph_body()
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="porcelainBg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FDFDFE"/>
      <stop offset="60%" stop-color="#FBFBFD"/>
      <stop offset="100%" stop-color="#F4F4F8"/>
    </linearGradient>
    <path id="squircleShape" d="{card_path}"/>
  </defs>
  <use href="#squircleShape" fill="url(#porcelainBg)"/>
  <use href="#squircleShape" fill="none" stroke="#D2D2D7" stroke-width="4"/>
  <g id="glyph" transform="translate(512,512) scale({scale:.5f}) translate(-512,-512)">
{glyph}
  </g>
</svg>
"""


def extract_icns_png(icns_path: Path, out_png: Path, size: int = 512) -> bool:
    if not icns_path.exists():
        return False
    subprocess.run(
        ["/usr/bin/sips", "-s", "format", "png", "-z", str(size), str(size), str(icns_path), "--out", str(out_png)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return True


def build_comparison(gpt_png: Path, out_path: Path) -> None:
    tmp_dir = ASSETS / "_cmp"
    tmp_dir.mkdir(exist_ok=True)
    aura_png = tmp_dir / "aura.png"
    gem_png = tmp_dir / "gem.png"
    has_aura = extract_icns_png(MED_ICNS, aura_png, 512)
    has_gem = extract_icns_png(GEMINI_ICNS, gem_png, 512)

    g = Image.open(gpt_png).convert("RGBA").resize((300, 300), Image.Resampling.LANCZOS)
    a = Image.open(aura_png).convert("RGBA").resize((300, 300), Image.Resampling.LANCZOS) if has_aura else g
    m = Image.open(gem_png).convert("RGBA").resize((300, 300), Image.Resampling.LANCZOS) if has_gem else g

    canvas = Image.new("RGBA", (1080, 660), (238, 240, 244, 255))
    draw = ImageDraw.Draw(canvas)

    # Top row: 3 icons side by side (AURA 素白医美 / Gemini 4 / GPT 额度管家)
    canvas.alpha_composite(a, (50, 42))
    canvas.alpha_composite(m, (390, 42))
    canvas.alpha_composite(g, (730, 42))

    # Light & Dark Dock bars
    draw.rounded_rectangle([50, 390, 1030, 505], radius=24, fill=(246, 247, 250, 255))
    draw.rounded_rectangle([50, 525, 1030, 640], radius=24, fill=(28, 28, 32, 255))
    for idx, img in enumerate([a, m, g]):
        sm = img.resize((82, 82), Image.Resampling.LANCZOS)
        x = 260 + idx * 240
        canvas.alpha_composite(sm, (x, 406))
        canvas.alpha_composite(sm, (x, 541))

    canvas.convert("RGB").save(out_path)
    shutil.rmtree(tmp_dir, ignore_errors=True)


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    svg_path = ASSETS / "med_style_app.svg"
    svg_path.write_text(build_app_icns_svg(), encoding="utf-8")

    iconset_dir = ASSETS / "AppIcon.iconset"
    if iconset_dir.exists():
        shutil.rmtree(iconset_dir)
    iconset_dir.mkdir(parents=True)

    cache: dict[int, Path] = {}
    for fname, px in ICONSET_SPECS:
        if px not in cache:
            out_png = iconset_dir / f"_tmp_{px}.png"
            subprocess.run(
                [RSVG_BIN, "-w", str(px), "-h", str(px), str(svg_path), "-o", str(out_png)],
                check=True,
            )
            cache[px] = out_png
        shutil.copyfile(cache[px], iconset_dir / fname)

    for p in cache.values():
        p.unlink(missing_ok=True)

    icon_1024 = ASSETS / "icon_1024.png"
    subprocess.run(
        [RSVG_BIN, "-w", "1024", "-h", "1024", str(svg_path), "-o", str(icon_1024)],
        check=True,
    )

    icns_out = ASSETS / "AppIcon.icns"
    subprocess.run(["/usr/bin/iconutil", "-c", "icns", str(iconset_dir), "-o", str(icns_out)], check=True)
    build_comparison(icon_1024, ASSETS / "compare_with_aura.png")
    print(f"Built {icns_out} and {ASSETS / 'compare_with_aura.png'}")


if __name__ == "__main__":
    main()
