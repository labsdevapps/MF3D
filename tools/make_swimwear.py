#!/usr/bin/env python3
"""Yetişkin plaj ve gece giysilerini (mayo, bikini, plaj elbisesi, gece elbisesi) MakeHuman gövde ağından üretir.

Gövdeye oturan parçalar (mayo, bikini, korse) gövde köşelerinin normal yönünde kaydırılmış kopyasıdır.
Etek gibi serbest parçalar halkalar halinde örülür; her köşe en yakın gövde köşesine bir ofsetle bağlanır.
Böylece hepsi gövdenin tüm ayarlarıyla (boy, kilo, cinsiyet...) birlikte şekil alır. Renkler köşe başınadır
(palette.png içindeki bir kareyi gösteren UV).

Kullanım:  python3 tools/make_swimwear.py mh/makehuman/data [önizleme_klasörü]
Çıktı:     tools/clothes/adult_*/   (sonra convert_makehuman.py çalıştırılır)
Adı adult_ ile başlayan giysiler yalnızca 18 yaş ve üzeri karakterlerde listelenir.
"""
import sys, os, json
import numpy as np
from PIL import Image

src = sys.argv[1]
PREV = sys.argv[2] if len(sys.argv) > 2 else None
HERE = os.path.dirname(os.path.abspath(__file__))
V, faces, g = [], [], None
for l in open(os.path.join(src, '3dobjs/base.obj')):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append(tuple(map(float, p[1:4])))
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f' and g == 'body': faces.append([int(x.split('/')[0]) - 1 for x in p[1:]])
nB = max(v for f in faces for v in f) + 1
P = np.array(V[:nB])
wt = json.load(open(os.path.join(src, 'rigs/default_weights.mhw')))['weights']
best = [(0.0, '')] * nB
for n, lst in wt.items():
    for v, w in lst:
        if v < nB and w > best[v][0]: best[v] = (w, n)
bone = [b[1].split('.')[0] for b in best]

N = np.zeros((nB, 3))
for f in faces:
    a, b, c = P[f[0]], P[f[1]], P[f[2]]
    n = np.cross(b - a, c - a)
    for v in f: N[v] += n
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
if N[:, 2][np.argmax(P[:, 2])] < 0: N = -N

ARM = ('clavicle', 'shoulder', 'upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')
HEADN = ('head', 'jaw', 'neck', 'levator', 'oris', 'orb', 'oculi', 'ris', 'eye', 'tongue', 'teeth', 'ear', 'nose')
FEET = ('foot', 'toe')
TORSO = ('spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'breast', 'pelvis')
LEG = ('upperleg', 'lowerleg')
isarm = np.array([b.startswith(ARM) for b in bone])
istorso = np.array([b.startswith(TORSO) for b in bone])
isleg = np.array([b.startswith(LEG) for b in bone])
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(np.clip(t, 0, 1))
X, Y, Z = P[:, 0], P[:, 1], P[:, 2]
AX = np.abs(X)

# ---- gövde kesiti (etek halkaları için): y'ye göre x/z sınırları (kollar hariç) ----
def envelope(y):
    m = (np.abs(Y - y) < 0.18) & ~isarm & (AX < 2.7) & (istorso | isleg)
    if not m.any(): m = (np.abs(Y - y) < 0.4) & ~isarm & (AX < 2.7)
    return AX[m].max(), Z[m].min(), Z[m].max()

# ---- yazıcı ----
def write_cloth(name, items, tris, palette):
    """items: [(ref_vertex, offset_xyz, renk_adi)], tris: item indekslerinden dörtgen/üçgen listesi"""
    folder = os.path.join(HERE, 'clothes', name); os.makedirs(folder, exist_ok=True)
    pal = list(palette.values()); pidx = {k: i for i, k in enumerate(palette)}
    img = Image.new('RGB', (8, 8), (128, 128, 128))
    for i, c in enumerate(pal): img.putpixel((i % 8, i // 8), tuple(c))
    img.save(os.path.join(folder, 'palette.png'))
    objv, rows, vts = [], [], []
    for ref, off, cn in items:
        off = np.asarray(off, dtype=float)
        objv.append(P[ref] + off)
        rows.append('%d %d %d 1.000000 0.000000 0.000000 %.6f %.6f %.6f' % (ref, ref, ref, off[0], off[1], off[2]))
        k = pidx[cn]; vts.append(((k % 8 + 0.5) / 8, 1 - (k // 8 + 0.5) / 8))
    with open(os.path.join(folder, name + '.obj'), 'w') as fo:
        fo.write('# ' + name + ' (make_swimwear.py)\n')
        for p in objv: fo.write('v %.5f %.5f %.5f\n' % tuple(p))
        for t in vts: fo.write('vt %.4f %.4f\n' % t)
        for f in tris: fo.write('f ' + ' '.join('%d/%d' % (i + 1, i + 1) for i in f) + '\n')
    sc = [l for l in open(os.path.join(HERE, 'mouth/teeth_base/teeth_base.mhclo')) if l.split()[:1] in (['x_scale'], ['y_scale'], ['z_scale'])]
    with open(os.path.join(folder, name + '.mhclo'), 'w') as fo:
        fo.write('# Üretilmiş giysi (tools/make_swimwear.py), CC0\nname %s\nobj_file %s.obj\nmaterial %s.mhmat\nz_depth 52\n' % (name, name, name))
        fo.writelines(sc)
        fo.write('verts 0\n' + '\n'.join(rows) + '\n')
    open(os.path.join(folder, name + '.mhmat'), 'w').write('name %s\ndiffuseTexture palette.png\n' % name)
    print(name, len(items), 'köşe', len(tris), 'yüz')
    return np.array(objv), np.array([pal[pidx[c]] for _, _, c in items]), tris

class Builder:
    """Gövdeye oturan köşeler + serbest (halka) köşeler tek giysi altında birleşir."""
    def __init__(self): self.items, self.tris, self.bmap = [], [], {}
    def body(self, mask, off_fn, col_fn):
        idx = [v for v in range(nB) if mask[v]]
        for v in idx:
            self.bmap[v] = len(self.items)
            self.items.append((v, N[v] * off_fn(v), col_fn(v)))
        for f in faces:
            if all(v in self.bmap for v in f): self.tris.append([self.bmap[v] for v in f])
    def free_vertex(self, pos, color):
        d = np.linalg.norm(P - pos, axis=1); ref = int(np.argmin(d))
        self.items.append((ref, pos - P[ref], color)); return len(self.items) - 1
    def loft(self, rings, color_fn):
        """rings: [(y, cx, cz, a, b)]; yukarıdan aşağıya halkalar, elips kesit"""
        K = 56; grid = []
        for ri, (y, cx, cz, a, b) in enumerate(rings):
            row = []
            for k in range(K):
                t = 2 * np.pi * k / K
                st, ct = np.sin(t), np.cos(t)
                pos = np.array([cx + a * np.sign(st) * abs(st) ** (2 / 3.0), y, cz + b * np.sign(ct) * abs(ct) ** (2 / 3.0)])   # t=0: ön (+z); süper-elips (p=3): uyluklar taşmasın
                row.append(self.free_vertex(pos, color_fn(ri, k, K, pos)))
            grid.append(row)
        for ri in range(len(rings) - 1):
            for k in range(K):
                k2 = (k + 1) % K
                self.tris.append([grid[ri][k], grid[ri][k2], grid[ri + 1][k2], grid[ri + 1][k]])
        return grid

def fix_winding(items, tris):
    """Üçgenleri dışa bakacak şekilde çevirir (gövde merkezinden uzaklığa göre)."""
    pos = np.array([P[r] + np.asarray(o) for r, o, _ in items])
    out = []
    for f in tris:
        q = pos[f]; n = np.cross(q[1] - q[0], q[2] - q[0]); c = q.mean(0)
        ctr = np.array([0, c[1], 0.2])
        out.append(f if n @ (c - ctr) >= 0 else f[::-1])
    return out

def emit(name, bld, palette):
    return write_cloth(name, bld.items, fix_winding(bld.items, bld.tris), palette)

front = lambda v: N[v, 2] > 0.25
back = lambda v: N[v, 2] < -0.25

# ---- gövde yükseklikleri (base.obj): omuz 5.4, göğüs 3.6-4.9, bel 2.9 (en dar), kalça üstü 1.0, kasık -0.5, diz -4.4, ayak bileği -7.5 ----
ishead = np.array([b.startswith(HEADN) for b in bone])
isfoot = np.array([b.startswith(FEET) for b in bone])
islow = np.array([b.startswith('lowerleg') for b in bone])
OK = ~isarm & ~ishead & ~isfoot & ~islow & (AX < 2.2)
STR = ~ishead & ~isfoot & np.array([b.startswith(TORSO + ('clavicle',)) for b in bone])    # askılar omuz köşelerini de kullanır
FR = N[:, 2] >= 0                       # ön yüz köşeleri

# ====== bikini (kadın) ======
BIK = {'main': (214, 70, 104), 'trim': (150, 36, 66)}
def bikini():
    b = Builder()
    cup_top = 4.9 - 1.0 * smooth((AX - 0.45) / 0.85)                    # üçgen kap: iç üstte uçlu, dışa doğru iner
    cup = OK & FR & (AX > 0.3) & (AX < 1.35) & (Y > 3.5) & (Y < cup_top)
    band = OK & (Y > 3.1) & (Y < 3.5) & (AX < 1.5)                      # göğüs altı bant
    strap = STR & (AX > 0.45) & (AX < 1.0) & (Y < 5.8) & ((FR & (Y >= 4.8)) | (~FR & (Y >= 3.4)))      # omuz askısı: önden arka banda     # boyun askısı
    b.body(cup | band | strap, lambda v: 0.13, lambda v: 'trim' if (3.1 < Y[v] < 3.5 or Y[v] > 4.8) else 'main')
    hip_cut = -0.6 + 0.85 * smooth(AX / 1.7)                         # bacak kesimi: ortada alçak, yanlarda yüksek
    bot = OK & (Y > hip_cut) & (Y < 0.8 - 0.3 * smooth(1 - AX / 1.0)) & (Y > -1.0)
    b.body(bot, lambda v: 0.14, lambda v: 'trim' if (Y[v] > 0.6 - 0.3 * smooth(1 - AX[v] / 1.0) or Y[v] < hip_cut[v] + 0.14) else 'main')
    return emit('adult_bikini', b, BIK)

# ====== mayo (kadın, tek parça) ======
SWF = {'main': (28, 82, 152), 'trim': (232, 238, 246), 'dark': (18, 54, 106)}
def swimsuit():
    b = Builder()
    hip_cut = -0.4 + 1.0 * smooth(AX / 1.7)
    # üst kenar: önde yuvarlak yaka, arkada derin sırt; kol çıkıntısında (|x|>1.1) kol yeri oyulur
    top_front = 4.55 + 0.85 * smooth((AX - 0.2) / 0.8)
    top_back = 4.0 + 1.4 * smooth((AX - 0.3) / 0.8)
    top = np.where(FR, top_front, top_back)
    top = np.where(AX > 1.0, top - 1.4 * smooth((AX - 1.0) / 0.3), top)
    m = OK & (Y < top) & (Y > hip_cut) & (AX < 1.75)
    m |= STR & (AX > 0.45) & (AX < 1.0) & (Y < 5.8) & ((FR & (Y >= 4.6)) | (~FR & (Y >= 4.0)))      # omuz askısı
    b.body(m, lambda v: 0.13, lambda v: 'trim' if (Y[v] > top[v] - 0.15 or Y[v] < hip_cut[v] + 0.16) and Y[v] < 5.0 else ('dark' if 2.75 < Y[v] < 3.05 else 'main'))
    return emit('adult_swimsuit', b, SWF)

# ====== erkek mayo (şort) ======
SWM = {'main': (24, 124, 156), 'trim': (240, 244, 246), 'band': (18, 84, 108)}
def trunks():
    b = Builder()
    m = OK & (Y < 1.0) & (Y > -2.75) & (AX < 2.1)
    b.body(m, lambda v: 0.15, lambda v: 'band' if Y[v] > 0.65 else ('trim' if Y[v] < -2.55 else 'main'))
    return emit('adult_trunks', b, SWM)

# ====== etekli elbiseler: gövde korseli + halka etek ======
def skirt_rings(y0, y1, n, m0, m1, flare=lambda t: t):
    out = []
    for i in range(n):
        t = i / (n - 1); y = y0 + (y1 - y0) * t
        xm, zmin, zmax = envelope(y)
        mg = m0 + (m1 - m0) * flare(t)
        out.append((y, 0.0, (zmin + zmax) / 2 + 0.05 * flare(t), xm + mg, (zmax - zmin) / 2 + mg * 0.9))
    return out

# ====== plaj elbisesi (kadın, kısa, ince askılı) ======
BCH = {'main': (250, 214, 92), 'flower': (232, 96, 92), 'band': (46, 150, 160), 'strap': (232, 96, 92)}
def beach_dress():
    b = Builder()
    top_y = np.where(FR, 5.0 - 0.45 * smooth(1 - AX / 0.9), 5.1)
    top_y = np.where(AX > 1.2, top_y - 0.5, top_y)
    m = OK & (Y < top_y) & (Y > 2.55) & (AX < 1.6)
    strap = STR & (AX > 0.45) & (AX < 1.0) & (Y < 5.8) & ((FR & (Y >= 4.8)) | (~FR & (Y >= 4.9)))
    b.body(m | strap, lambda v: 0.12, lambda v: 'strap' if (Y[v] >= 4.8 and 0.4 < AX[v] < 1.05) else ('band' if Y[v] < 2.95 else 'main'))
    rings = skirt_rings(2.6, -3.4, 18, 0.12, 0.9, flare=lambda t: smooth((t - 0.1) / 0.9))
    def col(ri, k, K, pos):
        if ri < 2 or ri >= len(rings) - 2: return 'band'
        return 'flower' if k % 4 == 0 else 'main'
    b.loft(rings, col)
    return emit('adult_beach_dress', b, BCH)

# ====== gece elbisesi (kadın, straplez, uzun, balık kesimi) ======
EVE = {'main': (110, 18, 44), 'trim': (210, 170, 84), 'dark': (78, 10, 30)}
def evening_dress():
    b = Builder()
    top_y = np.where(FR, 5.0 - 0.4 * smooth(1 - AX / 0.9), 5.15)
    top_y = np.where(AX > 1.3, top_y - 0.5, top_y)
    m = OK & (Y < top_y) & (Y > 2.55) & (AX < 1.6)
    b.body(m, lambda v: 0.13, lambda v: 'trim' if (Y[v] > top_y[v] - 0.16 or 2.55 < Y[v] < 2.85) else 'main')
    rings = skirt_rings(2.6, -7.5, 28, 0.2, 1.3, flare=lambda t: smooth((t - 0.6) / 0.4) ** 1.2)
    def col(ri, k, K, pos):
        if ri < 2 or ri >= len(rings) - 1: return 'trim'
        return 'main'
    b.loft(rings, col)
    return emit('adult_evening_dress', b, EVE)

res = {}
for fn in (bikini, swimsuit, trunks, beach_dress, evening_dress): res[fn.__name__] = fn()

# ---- önizleme: ön ve yan, düz gölgeli, gövde gri ----
if PREV:
    from PIL import ImageDraw
    os.makedirs(PREV, exist_ok=True)
    def render(polys_list, path):
        W = 420; im = Image.new('RGB', (W * 2, 760), (60, 66, 76)); d = ImageDraw.Draw(im); SC = 38
        for view in (0, 1):
            ox = view * W + W // 2; polys = []
            for pos, cols, fs, base in polys_list:
                for f in fs:
                    q = pos[f]; nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= (np.linalg.norm(nn) + 1e-9)
                    axis = np.array([0, 0, 1.0]) if view == 0 else np.array([1.0, 0, 0])
                    if nn @ axis < 0: nn = -nn
                    depth = (q @ axis).mean() + (0 if base else 0.01)
                    c = (cols[f].mean(0) if cols is not None else np.array([150, 140, 135])) * (0.55 + 0.45 * abs(nn @ axis))
                    pts = [(ox + (p[0] if view == 0 else -p[2]) * SC, 700 - (p[1] + 8.5) * SC) for p in q]
                    polys.append((depth, pts, tuple(int(max(0, min(255, k))) for k in c)))
            for depth, pts, c in sorted(polys, key=lambda t: t[0]): d.polygon(pts, fill=c)
        im.save(path)
    bodyfaces = [np.array(f) for f in faces]
    for key, (pos, cols, tris) in res.items():
        render([(P, None, bodyfaces, True), (pos, cols, [np.array(t) for t in tris], False)], os.path.join(PREV, key + '.png'))
