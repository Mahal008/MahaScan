import os
from PIL import Image
import numpy as np

def process_logo(input_path, output_paths):
    img = Image.open(input_path).convert("RGBA")
    data = np.array(img, dtype=np.float32)
    
    r, g, b, a = data[:, :, 0], data[:, :, 1], data[:, :, 2], data[:, :, 3]
    min_rgb = np.minimum(np.minimum(r, g), b)
    max_rgb = np.maximum(np.maximum(r, g), b)
    saturation = max_rgb - min_rgb
    
    # Pure white background has high min_rgb and low saturation
    # Interior bright yellow/cyan highlights have high saturation
    # Compute whiteness metric: how close the pixel is to pure white (255, 255, 255)
    # Using min_rgb adjusted by saturation so saturated yellow/cyan stays 100% opaque
    whiteness = min_rgb - (saturation * 0.35)
    
    # Ramp alpha from 1.0 at whiteness <= 200 to 0.0 at whiteness >= 246
    alpha_norm = np.clip((246.0 - whiteness) / (246.0 - 200.0), 0.0, 1.0)
    
    # Unmix white from semi-transparent edge pixels to prevent white halos
    mask_edge = (alpha_norm > 0.0) & (alpha_norm < 1.0)
    for c in range(3):
        channel = data[:, :, c]
        unmixed = np.where(
            mask_edge,
            np.clip((channel - (1.0 - alpha_norm) * 255.0) / np.maximum(alpha_norm, 0.05), 0.0, 255.0),
            channel
        )
        data[:, :, c] = unmixed
        
    data[:, :, 3] = np.round(alpha_norm * 255.0)
    
    result = Image.fromarray(data.astype(np.uint8), "RGBA")
    
    # Crop tightly around non-transparent bounding box with a small balanced padding
    bbox = result.getbbox()
    if bbox:
        pad = 12
        left = max(0, bbox[0] - pad)
        top = max(0, bbox[1] - pad)
        right = min(result.width, bbox[2] + pad)
        bottom = min(result.height, bbox[3] + pad)
        result = result.crop((left, top, right, bottom))
        
    for out_path in output_paths:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        result.save(out_path, "PNG")
        print(f"Saved transparent logo to {out_path} ({result.size[0]}x{result.size[1]})")

if __name__ == "__main__":
    raw_file = "logo_raw.jpg"
    outputs = [
        "public/assets/mahal-scan-logo.png",
        "src/assets/mahal-scan-logo.png",
        "assets/mahal-scan-logo.png"
    ]
    process_logo(raw_file, outputs)
