#!/usr/bin/env python3
"""Put the Nook crow icon and startup screen into the generated Android project.

Run from the `app/` folder after `npx cap add android`:  python3 scripts/apply_branding.py
It overwrites the default Capacitor files directly (no extra tools) and fails loudly if nothing changed.
"""
import hashlib, os, sys
from PIL import Image, ImageDraw

RES = "android/app/src/main/res"
A = "assets"
if not os.path.isdir(RES):
    sys.exit("Android project not found. Run `npx cap add android` first.")

def md5(p):
    return hashlib.md5(open(p, "rb").read()).hexdigest()

def circle(img):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).ellipse((0, 0) + img.size, fill=255)
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.paste(img.convert("RGBA"), (0, 0), m)
    return out

icon = Image.open(f"{A}/icon-only.png").convert("RGBA")
fg = Image.open(f"{A}/icon-foreground.png").convert("RGBA")
legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
adaptive = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

probe = f"{RES}/mipmap-xxxhdpi/ic_launcher.png"
before = md5(probe) if os.path.exists(probe) else None
n = 0
for d, px in legacy.items():
    folder = f"{RES}/mipmap-{d}"
    os.makedirs(folder, exist_ok=True)
    sq = icon.resize((px, px), Image.LANCZOS)
    sq.save(f"{folder}/ic_launcher.png")
    circle(sq).save(f"{folder}/ic_launcher_round.png")
    fg.resize((adaptive[d], adaptive[d]), Image.LANCZOS).save(f"{folder}/ic_launcher_foreground.png")
    n += 3

# Rewrite the adaptive-icon definitions so Android 8+ really uses our crow (the default
# Capacitor ones can point at its blue X vector drawables instead of the PNGs written above).
os.makedirs(f"{RES}/mipmap-anydpi-v26", exist_ok=True)
os.makedirs(f"{RES}/values", exist_ok=True)
open(f"{RES}/values/nook_colors.xml", "w").write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="nook_icon_bg">#FFFFFF</color>\n</resources>\n')
ADAPTIVE = ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/nook_icon_bg"/>\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
            '</adaptive-icon>\n')
for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
    open(f"{RES}/mipmap-anydpi-v26/{name}", "w").write(ADAPTIVE)
    n += 1
# Remove any other copies (e.g. mipmap-anydpi / -v24 vectors) that could win over ours.
for root, _, files in os.walk(RES):
    for f in files:
        if f in ("ic_launcher.xml", "ic_launcher_round.xml") and "mipmap-anydpi-v26" not in root:
            os.remove(os.path.join(root, f))

# Startup screen: crow centred on white, same size as every default splash image.
src = Image.open(f"{A}/splash.png").convert("RGB")
for root, _, files in os.walk(RES):
    for f in files:
        if f == "splash.png":
            p = os.path.join(root, f)
            w, h = Image.open(p).size
            s = min(w, h)
            canvas = Image.new("RGB", (w, h), (255, 255, 255))
            canvas.paste(src.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
            canvas.save(p)
            n += 1

after = md5(probe)
print(f"wrote {n} files")
print("launcher icon changed:", before != after)
if before == after:
    sys.exit("Icon did not change. Aborting.")
