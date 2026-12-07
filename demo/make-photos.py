# Draws a simple illustration for each curtain model, 800x600 (4:3), for the demo. A real shop uploads its own photos.
#   python3 demo/make-photos.py
import math
from PIL import Image, ImageDraw, ImageFilter
W, H = 800, 600
def mix(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def room(d, wall=(238, 232, 224)):
    for y in range(H):
        d.line([(0, y), (W, y)], fill=mix(wall, (214, 206, 196), y / H))
    d.rectangle([0, 500, W, H], fill=(196, 178, 154))            # floor
def window(d, x0=190, y0=110, x1=610, y1=470):
    for y in range(y0, y1):
        d.line([(x0, y), (x1, y)], fill=mix((196, 226, 250), (236, 246, 255), (y - y0) / (y1 - y0)))
    d.rectangle([x0, y0, x1, y1], outline=(250, 250, 250), width=10)
    d.line([((x0 + x1) // 2, y0), ((x0 + x1) // 2, y1)], fill=(250, 250, 250), width=6)
def rod(d, y=96, x0=120, x1=680, col=(120, 120, 124)):
    d.rounded_rectangle([x0, y, x1, y + 10], radius=5, fill=col)
    for x in (x0, x1): d.ellipse([x - 10, y - 4, x + 10, y + 16], fill=col)
def drape(im, x0, x1, top, bot, col, folds, wave=0, rings=False):
    d = ImageDraw.Draw(im)
    for x in range(x0, x1):
        t = (x - x0) / (x1 - x0)
        shade = 0.5 + 0.5 * math.sin(t * folds * math.pi * 2)
        c = mix(tuple(int(v * 0.72) for v in col), tuple(min(255, int(v * 1.12)) for v in col), shade)
        off = int(math.sin(t * folds * math.pi * 2) * wave)
        d.line([(x, top + off), (x, bot)], fill=c)
    if rings:
        for i in range(7):
            cx = x0 + (x1 - x0) * (i + 0.5) / 7
            d.ellipse([cx - 9, top - 4, cx + 9, top + 14], outline=(210, 210, 214), width=4)
def save(name, im): im.convert("RGB").save(f"demo/photos/{name}.jpg", quality=84)
def scene(): 
    im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im); room(d); window(d); return im, d
def curtains(id_, col, folds=9, wave=0, rings=False, rodcol=(120, 120, 124)):
    im, d = scene(); rod(d, col=rodcol)
    drape(im, 120, 330, 112, 505, col, folds, wave, rings); drape(im, 470, 680, 112, 505, col, folds, wave, rings); save(id_, im)
def blind(id_, kind):
    im, d = scene(); x0, y0, x1, y1 = 190, 110, 610, 470
    if kind == "roman":
        n = 6; hgt = (y1 - y0) // n
        for i in range(n):
            ya = y0 + i * hgt
            for y in range(ya, ya + hgt):
                t = (y - ya) / hgt; d.line([(x0, y), (x1, y)], fill=mix((214, 196, 168), (170, 150, 122), t ** 1.6))
            d.line([(x0, ya), (x1, ya)], fill=(150, 130, 104), width=2)
    if kind == "zebra":
        n = 18; hgt = (y1 - y0) // n
        for i in range(n): d.rectangle([x0, y0 + i * hgt, x1, y0 + (i + 1) * hgt], fill=(244, 244, 244) if i % 2 else (98, 98, 104))
    if kind == "venetian":
        n = 30; hgt = (y1 - y0) // n
        for i in range(n):
            ya = y0 + i * hgt; d.rectangle([x0, ya, x1, ya + hgt - 3], fill=(226, 228, 230)); d.line([(x0, ya + hgt - 3), (x1, ya + hgt - 3)], fill=(168, 170, 174), width=2)
    if kind == "wooden":
        n = 16; hgt = (y1 - y0) // n
        for i in range(n):
            ya = y0 + i * hgt
            for y in range(ya, ya + hgt - 3): d.line([(x0, y), (x1, y)], fill=mix((176, 124, 76), (140, 92, 54), (y - ya) / hgt))
            for k in range(12): d.line([(x0 + k * 36, ya + 4), (x0 + k * 36 + 24, ya + 6)], fill=(128, 84, 48))
    if kind == "vertical":
        n = 14; wd = (x1 - x0) // n
        for i in range(n):
            xa = x0 + i * wd
            for x in range(xa, xa + wd - 3): d.line([(x, y0), (x, y1 + 20)], fill=mix((246, 244, 238), (214, 210, 200), (x - xa) / wd))
    if kind == "pvc":
        d.rectangle([x0, y0, x1, y1], fill=(206, 232, 214))
        for i in range(0, x1 - x0, 60): d.line([(x0 + i, y0), (x0 + i, y1)], fill=(230, 246, 236), width=3)
        d.rectangle([x0, y0, x1, y1], outline=(90, 110, 100), width=10)
        for i in range(8): d.ellipse([x0 + 20 + i * 48, y1 - 70, x0 + 70 + i * 48, y1 - 10], fill=(84, 150, 96))
    d.rectangle([x0 - 14, y0 - 22, x1 + 14, y0 - 4], fill=(110, 110, 116))
    save(id_, im)
curtains(16, (196, 152, 142), folds=10)
curtains(17, (150, 170, 190), folds=7, wave=12)
curtains(18, (216, 206, 188), folds=8, rings=True, rodcol=(190, 192, 198))
curtains(19, (118, 132, 120), folds=8, rings=True, rodcol=(88, 90, 96))
blind(20, "roman"); blind(21, "zebra"); blind(22, "venetian"); blind(23, "wooden"); blind(24, "vertical"); blind(25, "pvc")
print("ok")
