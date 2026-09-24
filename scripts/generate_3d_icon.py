import math
import os
import shutil
import numpy as np
from PIL import Image, ImageDraw

WIDTH = 480
HEIGHT = 480
NUM_FRAMES = 60  # 2.0s loop at 30fps
FPS = 30

TEMP_DIR = "tmp_frames"
os.makedirs(TEMP_DIR, exist_ok=True)

# Coin geometry parameters
COIN_RADIUS = 130
INNER_RADIUS = 112
CORE_RADIUS = 96
COIN_THICKNESS = 24
SEGS = 72

# Angles for circles
angles = np.linspace(0, 2 * math.pi, SEGS, endpoint=False)
circle_xy = np.column_stack([np.cos(angles), np.sin(angles)])

# Analytical transformation
TILT_X = math.radians(14)  # 14 degrees forward tilt
LIGHT = np.array([-0.4, -0.7, 0.6])
LIGHT = LIGHT / np.linalg.norm(LIGHT)
VIEW = np.array([0.0, 0.0, 1.0])

def calc_color(normal, base_color, spec_color=(255, 255, 240), shininess=32, ambient=0.22):
    dot = max(0.0, float(np.dot(normal, LIGHT)))
    refl = 2.0 * dot * normal - LIGHT
    refl_len = np.linalg.norm(refl)
    refl = refl / refl_len if refl_len > 1e-6 else normal
    spec = max(0.0, float(np.dot(refl, VIEW))) ** shininess
    
    r = int(np.clip(base_color[0] * (ambient + (1.0 - ambient) * dot) + spec_color[0] * spec * 0.75, 0, 255))
    g = int(np.clip(base_color[1] * (ambient + (1.0 - ambient) * dot) + spec_color[1] * spec * 0.75, 0, 255))
    b = int(np.clip(base_color[2] * (ambient + (1.0 - ambient) * dot) + spec_color[2] * spec * 0.75, 0, 255))
    return (r, g, b)

def transform_pt(x, y, z, angle_y):
    # Rotate Y
    cy = math.cos(angle_y)
    sy = math.sin(angle_y)
    x1 = x * cy + z * sy
    y1 = y
    z1 = -x * sy + z * cy
    
    # Rotate X
    cx = math.cos(TILT_X)
    sx = math.sin(TILT_X)
    x2 = x1
    y2 = y1 * cx - z1 * sx
    z2 = y1 * sx + z1 * cx
    
    return x2, y2, z2

def project(x, y, z, fov=600):
    scale = fov / (z + 550.0)
    px = x * scale + WIDTH / 2.0
    py = y * scale + HEIGHT / 2.0
    return (px, py)

# Embossed 3D Lightning Bolt points (centered)
raw_bolt = np.array([
    [0.0, -78.0],
    [38.0, -12.0],
    [8.0, -6.0],
    [30.0, 78.0],
    [-30.0, 12.0],
    [-4.0, 6.0]
])

# Sparkle particles
np.random.seed(1337)
NUM_PARTICLES = 22
p_r = np.random.uniform(150, 205, NUM_PARTICLES)
p_phase = np.random.uniform(0, 2 * math.pi, NUM_PARTICLES)
p_speed = np.random.choice([1.0, -1.0, 0.7, -0.7, 1.3], NUM_PARTICLES)
p_y = np.random.uniform(-100, 100, NUM_PARTICLES)
p_size = np.random.uniform(2.2, 4.5, NUM_PARTICLES)

print("Generating 3D animation frames...")

for frame in range(NUM_FRAMES):
    angle_y = (frame / NUM_FRAMES) * 2 * math.pi
    
    # Normal of the front face
    # unrotated normal: (0, 0, 1)
    fnx, fny, fnz = transform_pt(0, 0, 1, angle_y)
    f_norm = np.array([fnx, fny, fnz])
    f_norm = f_norm / np.linalg.norm(f_norm)
    
    front_facing = f_norm[2] >= 0.0
    
    # Canvas
    img = Image.new("RGB", (WIDTH, HEIGHT), (9, 13, 22))
    draw = ImageDraw.Draw(img)
    
    # Ambient radial cyan/gold aura in background
    aura = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    a_draw = ImageDraw.Draw(aura)
    for rad in range(210, 20, -15):
        alpha = int(38 * (1.0 - rad / 210))
        # subtle pulsing
        pulse = 1.0 + 0.06 * math.sin(angle_y * 2)
        r_actual = int(rad * pulse)
        a_draw.ellipse(
            (WIDTH/2 - r_actual, HEIGHT/2 - r_actual, WIDTH/2 + r_actual, HEIGHT/2 + r_actual),
            fill=(0, 215, 255, alpha)
        )
    img = Image.alpha_composite(img.convert("RGBA"), aura).convert("RGB")
    draw = ImageDraw.Draw(img)
    
    # Precompute edge points
    z_f = COIN_THICKNESS / 2.0
    z_b = -COIN_THICKNESS / 2.0
    
    f_outer_pts = [transform_pt(circle_xy[i, 0] * COIN_RADIUS, circle_xy[i, 1] * COIN_RADIUS, z_f, angle_y) for i in range(SEGS)]
    b_outer_pts = [transform_pt(circle_xy[i, 0] * COIN_RADIUS, circle_xy[i, 1] * COIN_RADIUS, z_b, angle_y) for i in range(SEGS)]
    
    # Draw cylinder edge quads
    # Each quad has normal pointing outward from coin axis
    edge_quads = []
    for i in range(SEGS):
        next_i = (i + 1) % SEGS
        p1 = f_outer_pts[i]
        p2 = f_outer_pts[next_i]
        p3 = b_outer_pts[next_i]
        p4 = b_outer_pts[i]
        
        # Midpoint on circle for outward normal
        mid_ang = (angles[i] + angles[next_i]) / 2.0
        if next_i == 0:
            mid_ang = (angles[i] + 2 * math.pi) / 2.0
        
        # Outward radial normal transformed
        r_nx, r_ny, r_nz = transform_pt(math.cos(mid_ang), math.sin(mid_ang), 0, angle_y)
        quad_norm = np.array([r_nx, r_ny, r_nz])
        quad_norm = quad_norm / np.linalg.norm(quad_norm)
        
        # Draw if facing towards camera
        if quad_norm[2] > -0.05:
            avg_z = (p1[2] + p2[2] + p3[2] + p4[2]) / 4.0
            pts2d = [project(*p1), project(*p2), project(*p3), project(*p4)]
            # Alternating milled coin grooves
            base_col = (255, 185, 35) if (i % 2 == 0) else (215, 145, 20)
            col = calc_color(quad_norm, base_col, spec_color=(255, 245, 190), shininess=18)
            edge_quads.append((avg_z, pts2d, col))
            
    # Sort edge quads back-to-front
    edge_quads.sort(key=lambda q: q[0])
    for _, pts2d, col in edge_quads:
        draw.polygon(pts2d, fill=col)

    # Now draw the active face (Front or Back)
    cur_norm = f_norm if front_facing else -f_norm
    active_z = z_f if front_facing else z_b
    sign_z = 1.0 if front_facing else -1.0
    
    # Face outer rim
    f_rim_3d = [transform_pt(circle_xy[i, 0] * COIN_RADIUS, circle_xy[i, 1] * COIN_RADIUS, active_z, angle_y) for i in range(SEGS)]
    f_rim_2d = [project(*p) for p in f_rim_3d]
    rim_col = calc_color(cur_norm, (255, 200, 48), spec_color=(255, 255, 220), shininess=36)
    rim_outline = (255, 235, 140) if front_facing else (230, 180, 60)
    draw.polygon(f_rim_2d, fill=rim_col, outline=rim_outline)
    
    # Beveled step ring
    f_step_3d = [transform_pt(circle_xy[i, 0] * INNER_RADIUS, circle_xy[i, 1] * INNER_RADIUS, active_z + 1.0 * sign_z, angle_y) for i in range(SEGS)]
    f_step_2d = [project(*p) for p in f_step_3d]
    step_col = calc_color(cur_norm, (225, 160, 25), spec_color=(255, 235, 170), shininess=24)
    draw.polygon(f_step_2d, fill=step_col, outline=(255, 215, 80))

    # Inner core face (Luxurious dark metallic cyan/navy)
    f_core_3d = [transform_pt(circle_xy[i, 0] * CORE_RADIUS, circle_xy[i, 1] * CORE_RADIUS, active_z + 1.5 * sign_z, angle_y) for i in range(SEGS)]
    f_core_2d = [project(*p) for p in f_core_3d]
    core_col = calc_color(cur_norm, (16, 25, 42), spec_color=(0, 230, 255), shininess=20)
    draw.polygon(f_core_2d, fill=core_col, outline=(0, 215, 255))

    # Embossed 3D Lightning Bolt on the face
    bolt_pts = np.copy(raw_bolt)
    if not front_facing:
        # Flip X for back face
        bolt_pts[:, 0] *= -1.0
        
    bolt_depth = active_z + 6.0 * sign_z
    
    # Bolt base bevel (Golden backing)
    b_bevel_3d = [transform_pt(bolt_pts[i, 0] * 1.12, bolt_pts[i, 1] * 1.12, bolt_depth - 1.5 * sign_z, angle_y) for i in range(len(bolt_pts))]
    b_bevel_2d = [project(*p) for p in b_bevel_3d]
    b_bevel_col = calc_color(cur_norm, (255, 195, 40), spec_color=(255, 255, 210), shininess=30)
    draw.polygon(b_bevel_2d, fill=b_bevel_col)
    
    # Bolt main body (Electric Cyan / Diamond Neon)
    b_main_3d = [transform_pt(bolt_pts[i, 0], bolt_pts[i, 1], bolt_depth, angle_y) for i in range(len(bolt_pts))]
    b_main_2d = [project(*p) for p in b_main_3d]
    b_main_col = calc_color(cur_norm, (0, 240, 255), spec_color=(255, 255, 255), shininess=45, ambient=0.55)
    draw.polygon(b_main_2d, fill=b_main_col, outline=(255, 255, 255))
    
    # Bolt inner highlight streak
    b_hl_3d = [transform_pt(bolt_pts[i, 0] * 0.55, bolt_pts[i, 1] * 0.55, bolt_depth + 1.0 * sign_z, angle_y) for i in range(len(bolt_pts))]
    b_hl_2d = [project(*p) for p in b_hl_3d]
    draw.polygon(b_hl_2d, fill=(210, 250, 255))

    # Sparkle particles (depth-sorted)
    particles = []
    for p_idx in range(NUM_PARTICLES):
        ang = p_phase[p_idx] + angle_y * p_speed[p_idx]
        px = math.cos(ang) * p_r[p_idx]
        pz = math.sin(ang) * p_r[p_idx]
        py = p_y[p_idx] + math.sin(ang * 2.5) * 16.0
        
        p3d = transform_pt(px, py, pz, 0)
        p2d = project(*p3d)
        particles.append((p3d[2], p2d, p_size[p_idx], p_idx))
        
    particles.sort(key=lambda p: p[0])
    for z_depth, (px, py), sz, p_idx in particles:
        # Scale with depth
        cur_sz = sz * (1.0 + (z_depth / 350.0) * 0.35)
        cur_sz = max(1.5, cur_sz)
        
        color = (0, 245, 255) if (p_idx % 2 == 0) else (255, 225, 95)
        draw.ellipse((px - cur_sz, py - cur_sz, px + cur_sz, py + cur_sz), fill=color)
        
        # Glint cross for prominent sparkles
        if z_depth > 20 and cur_sz > 3.0:
            draw.line((px - cur_sz * 1.8, py, px + cur_sz * 1.8, py), fill=(255, 255, 255), width=1)
            draw.line((px, py - cur_sz * 1.8, px, py + cur_sz * 1.8), fill=(255, 255, 255), width=1)

    frame_path = os.path.join(TEMP_DIR, f"f_{frame:03d}.png")
    img.save(frame_path)

print("Encoding MP4 and GIF...")
OUTPUT_MP4 = "public/brand/telegram-rotating-icon.mp4"
OUTPUT_GIF = "public/brand/telegram-rotating-icon.gif"
LEGACY_BANNER = "public/brand/telegram-banner.gif"

# High quality MP4 (H.264 high profile, 30fps)
os.system(
    f'ffmpeg -y -framerate {FPS} -i {TEMP_DIR}/f_%03d.png '
    f'-c:v libx264 -pix_fmt yuv420p -profile:v high -level 4.0 -crf 19 -movflags +faststart {OUTPUT_MP4}'
)

# High quality GIF (palettegen + paletteuse)
PALETTE = f"{TEMP_DIR}/palette.png"
os.system(f'ffmpeg -y -i {TEMP_DIR}/f_%03d.png -vf "palettegen=stats_mode=diff" {PALETTE}')
os.system(
    f'ffmpeg -y -framerate {FPS} -i {TEMP_DIR}/f_%03d.png -i {PALETTE} '
    f'-lavfi "paletteuse=dither=bayer:bayer_scale=2" -loop 0 {OUTPUT_GIF}'
)

# Sync with legacy banner path
shutil.copyfile(OUTPUT_GIF, LEGACY_BANNER)

shutil.rmtree(TEMP_DIR, ignore_errors=True)
print("Done! Perfectly rendered 3D rotating icon.")

