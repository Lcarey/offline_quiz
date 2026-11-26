"""
Generate high-resolution icons for iPad Home Screen and PWA Manifest.
Uses PIL to create a colorful, kid-friendly app icon featuring a glowing brain/atom design.
"""
from PIL import Image, ImageDraw, ImageFont
import math

def draw_quiz_icon(size):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded rectangle background with a vibrant gradient-like feel
    radius = int(size * 0.22)
    # Background color: deep modern indigo/violet
    bg_color = (79, 70, 229, 255) # Indigo 600
    accent_color = (236, 72, 153, 255) # Pink 500
    gold_color = (251, 191, 36, 255) # Amber 400
    cyan_color = (34, 211, 238, 255) # Cyan 400

    # Draw rounded rect
    draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=bg_color)

    # Subtle inner border/glow
    draw.rounded_rectangle([2, 2, size - 3, size - 3], radius=radius, outline=(129, 140, 248, 120), width=int(size * 0.02))

    cx, cy = size // 2, size // 2

    # Draw an atom orbit / science ring (Physics & Genetics theme)
    orbit_r_x = int(size * 0.36)
    orbit_r_y = int(size * 0.14)
    line_w = max(2, int(size * 0.035))

    for angle in [30, -30, 90]:
        rad = math.radians(angle)
        # Create temporary image for rotated ellipse
        orbit_img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        orbit_draw = ImageDraw.Draw(orbit_img)
        bbox = [cx - orbit_r_x, cy - orbit_r_y, cx + orbit_r_x, cy + orbit_r_y]
        orbit_draw.ellipse(bbox, outline=(255, 255, 255, 140), width=line_w)
        # Rotate around center
        rotated = orbit_img.rotate(angle, resample=Image.BICUBIC, center=(cx, cy))
        img = Image.alpha_composite(img, rotated)

    draw = ImageDraw.Draw(img)

    # Center nucleus / lightbulb or glowing star
    nucleus_r = int(size * 0.14)
    draw.ellipse([cx - nucleus_r, cy - nucleus_r, cx + nucleus_r, cy + nucleus_r], fill=gold_color)
    
    # Inner bright dot
    inner_r = int(size * 0.07)
    draw.ellipse([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r], fill=(255, 255, 255, 255))

    # Little electron dots on orbits
    dots = [
        (cx + int(orbit_r_x * 0.7 * math.cos(math.radians(30))), cy + int(orbit_r_x * 0.7 * math.sin(math.radians(30)))),
        (cx - int(orbit_r_x * 0.75 * math.cos(math.radians(-30))), cy - int(orbit_r_x * 0.75 * math.sin(math.radians(-30)))),
        (cx, cy - int(orbit_r_x * 0.65))
    ]
    dot_r = max(3, int(size * 0.045))
    for x, y in dots:
        draw.ellipse([x - dot_r, y - dot_r, x + dot_r, y + dot_r], fill=cyan_color, outline=(255, 255, 255, 230), width=max(1, int(size*0.01)))

    # A cute checkmark or quiz banner badge at bottom right
    badge_cx = int(size * 0.78)
    badge_cy = int(size * 0.78)
    badge_r = int(size * 0.16)
    draw.ellipse([badge_cx - badge_r, badge_cy - badge_r, badge_cx + badge_r, badge_cy + badge_r], fill=(16, 185, 129, 255), outline=(255, 255, 255, 255), width=max(2, int(size * 0.025)))

    # Draw checkmark inside badge
    check_coords = [
        (badge_cx - int(badge_r * 0.45), badge_cy),
        (badge_cx - int(badge_r * 0.1), badge_cy + int(badge_r * 0.4)),
        (badge_cx + int(badge_r * 0.5), badge_cy - int(badge_r * 0.35))
    ]
    draw.line(check_coords, fill=(255, 255, 255, 255), width=max(2, int(size * 0.035)), joint='curve')

    return img

if __name__ == '__main__':
    sizes = {
        'icon-192.png': 192,
        'icon-512.png': 512,
        'apple-touch-icon.png': 180
    }
    for filename, size in sizes.items():
        out_path = f'/Users/lcarey/Projects/offline_quiz/icons/{filename}'
        icon = draw_quiz_icon(size)
        icon.save(out_path)
        print(f'Generated {out_path} ({size}x{size})')
