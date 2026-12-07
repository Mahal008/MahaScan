import os
from PIL import Image, ImageDraw

LOGO_PATH = "public/assets/mahal-scan-logo.png"
ANDROID_RES = "android/app/src/main/res"
NAVY_BG = (10, 25, 47, 255)   # #0a192f
WHITE_BG = (255, 255, 255, 255)

def fit_logo_centered(logo: Image.Image, target_w: int, target_h: int, ratio: float, bg_color):
    canvas = Image.new("RGBA", (target_w, target_h), bg_color)
    max_w = int(target_w * ratio)
    max_h = int(target_h * ratio)
    scale = min(max_w / logo.width, max_h / logo.height)
    new_w = max(1, int(logo.width * scale))
    new_h = max(1, int(logo.height * scale))
    resized = logo.resize((new_w, new_h), Image.Resampling.LANCZOS)
    x = (target_w - new_w) // 2
    y = (target_h - new_h) // 2
    canvas.alpha_composite(resized, (x, y))
    return canvas

def make_round_icon(img: Image.Image) -> Image.Image:
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out

def generate_all():
    if not os.path.exists(LOGO_PATH):
        raise FileNotFoundError(f"Missing official logo: {LOGO_PATH}")
    if not os.path.exists(ANDROID_RES):
        raise FileNotFoundError(f"Android res directory not found yet: {ANDROID_RES}")

    logo = Image.open(LOGO_PATH).convert("RGBA")

    # 1. Launcher Icons (mipmap-*)
    mipmap_sizes = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }

    for folder, (legacy_px, adaptive_px) in mipmap_sizes.items():
        out_dir = os.path.join(ANDROID_RES, folder)
        os.makedirs(out_dir, exist_ok=True)

        # Standard square icon (white card with subtle breathing room so blue/cyan/gold pops!)
        sq = fit_logo_centered(logo, legacy_px, legacy_px, 0.78, WHITE_BG)
        sq.save(os.path.join(out_dir, "ic_launcher.png"), "PNG")

        # Round icon
        rd = make_round_icon(fit_logo_centered(logo, legacy_px, legacy_px, 0.72, WHITE_BG))
        rd.save(os.path.join(out_dir, "ic_launcher_round.png"), "PNG")

        # Adaptive foreground (transparent background, 60% safe zone so Android never clips emblem!)
        fg = fit_logo_centered(logo, adaptive_px, adaptive_px, 0.58, (0, 0, 0, 0))
        fg.save(os.path.join(out_dir, "ic_launcher_foreground.png"), "PNG")

    # 2. Branded Splash Screens (drawable/ and drawable-port/land-*)
    splash_targets = {
        "drawable": (1080, 1920),
        "drawable-port-mdpi": (320, 480),
        "drawable-port-hdpi": (480, 800),
        "drawable-port-xhdpi": (720, 1280),
        "drawable-port-xxhdpi": (960, 1600),
        "drawable-port-xxxhdpi": (1280, 1920),
        "drawable-land-mdpi": (480, 320),
        "drawable-land-hdpi": (800, 480),
        "drawable-land-xhdpi": (1280, 720),
        "drawable-land-xxhdpi": (1600, 960),
        "drawable-land-xxxhdpi": (1920, 1280),
    }

    for folder, (w, h) in splash_targets.items():
        out_dir = os.path.join(ANDROID_RES, folder)
        os.makedirs(out_dir, exist_ok=True)
        splash = fit_logo_centered(logo, w, h, 0.38 if h >= w else 0.34, NAVY_BG)
        splash.convert("RGB").save(os.path.join(out_dir, "splash.png"), "PNG")

    # Update adaptive icon background color to clean white so emblem pops crisply on Android home screens
    bg_xml_path = os.path.join(ANDROID_RES, "values", "ic_launcher_background.xml")
    os.makedirs(os.path.dirname(bg_xml_path), exist_ok=True)
    with open(bg_xml_path, "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n')

    print("Generated all Mahal Scan Android launcher icons and splash screens successfully.")

if __name__ == "__main__":
    generate_all()
