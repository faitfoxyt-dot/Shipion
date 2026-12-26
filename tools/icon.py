# Иконка для iPhone по той же геометрии, что tools/icon.py Android-версии (отпечаток + линия сканера + уголки).
import math, random, sys
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
cx, cy = 54, 54
segs = []
random.seed(3)
for i in range(6):
    rx = 4 + i*3.8; ry = rx*1.22
    gap = max(24, 120 - i*22)
    frm, to = 90 + gap/2, 450 - gap/2
    cuts = sorted(random.sample(range(int(frm)+30, int(to)-30, 7), 1 if i % 2 else 2))
    bounds = [frm] + cuts + [to]
    for k in range(len(bounds)-1):
        a, b = bounds[k] + (6 if k else 0), bounds[k+1]
        if b - a <= 8: continue
        n = max(3, int((b-a)/5)); pts = []
        for j in range(n+1):
            t = math.radians(a + (b-a)*j/n)
            y = cy + (ry if math.sin(t) < 0 else ry*0.9)*math.sin(t)
            pts.append((cx + rx*math.cos(t), y))
        segs.append(pts)
# окно 18..90 (как видно на Android) растягиваем на весь квадрат
S = 1024; X0 = 12; U = S/84.0
def P(x, y): return ((x-X0)*U, (y-X0)*U)
def draw(dr, scale_w=1.0):
    for p in segs:
        dr.line([P(*q) for q in p], fill=(51,255,133), width=int(2.4*U*scale_w), joint='curve')
        for q in (p[0], p[-1]):
            x, y = P(*q); r = 2.4*U*scale_w/2; dr.ellipse([x-r, y-r, x+r, y+r], fill=(51,255,133))
    for a, b, c in [((30,38),(30,31),(37,31)),((71,31),(78,31),(78,38)),((30,72),(30,79),(37,79)),((71,79),(78,79),(78,72))]:
        dr.line([P(*a), P(*b), P(*c)], fill=(51,255,133), width=int(2.8*U*scale_w), joint='curve')
        for q in (a, c):
            x, y = P(*q); r = 2.8*U*scale_w/2; dr.ellipse([x-r, y-r, x+r, y+r], fill=(51,255,133))
bg = Image.new('RGB', (S, S), (5, 8, 10))
# мягкое зелёное свечение сверху, как фон приложения
glow = Image.new('RGB', (S, S), (0, 0, 0)); gd = ImageDraw.Draw(glow)
gd.ellipse([S*0.1, S*0.05, S*0.9, S*0.85], fill=(14, 60, 34))
glow = glow.filter(ImageFilter.GaussianBlur(S*0.12))
bg = Image.composite(Image.new('RGB', (S, S), (0,0,0)), bg, Image.new('L', (S, S), 0))
bg = Image.blend(bg, glow, 0.55)
# неоновое свечение линий
lines = Image.new('RGB', (S, S), (0, 0, 0)); draw(ImageDraw.Draw(lines), 1.3)
halo = lines.filter(ImageFilter.GaussianBlur(S*0.018))
from PIL import ImageChops
bg = ImageChops.add(bg, Image.eval(halo, lambda v: int(v*0.4)))
dr = ImageDraw.Draw(bg); draw(dr)
y = P(0, 60)[1]
dr.line([P(29, 60), P(79, 60)], fill=(233, 255, 241), width=int(2.6*U))
for x in (29, 79):
    px, py = P(x, 60); r = 1.3*U; dr.ellipse([px-r, py-r, px+r, py+r], fill=(233,255,241))
for size, name in [(180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png'), (1024, 'icon-1024.png')]:
    bg.resize((size, size), Image.LANCZOS).save(f'{out}/{name}')
