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

# ---- kesim çizgisi için sürekli alan yardımcıları ----
# Bir giysi bir "alan" f ile tanımlanır: f > 0 içeride, f = 0 kesim çizgisi. Yüzler köşe seçimiyle değil çizgide kırpılır,
# böylece kenarlar testere dişi yerine düz çıkar. Kemik gibi ayrık ölçütler komşu köşelerle yumuşatılıp sürekli yapılır.
_ea = np.array([(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))])
_ea = np.concatenate([_ea, _ea[:, ::-1]])
_deg = np.bincount(_ea[:, 0], minlength=nB).astype(float)
def soft(b, it=4):
    f = np.where(b, 1.0, -1.0)
    for _ in range(it):
        acc = np.zeros(nB); np.add.at(acc, _ea[:, 0], f[_ea[:, 1]])
        f = 0.5 * f + 0.5 * acc / np.maximum(_deg, 1)
    return f
BUSTW = smooth((Y - 3.2) / 0.3) * smooth((5.1 - Y) / 0.4) * smooth((1.7 - AX) / 0.3) * smooth((N[:, 2] + 0.1) / 0.3)   # ön göğüs bölgesi
def surface(off_fn, w=None, iters=20, clear=0.03):
    """giysi yüzeyi = gövde + normal ofseti; w ağırlıklı bölgede yumuşatılır (göğüs ucu görünmesin; bol giysilerde her yerde),
    gövdenin clear kadar üstünde kalır"""
    off = np.array([off_fn(v) for v in range(nB)]) if callable(off_fn) else np.full(nB, float(off_fn))
    wv = BUSTW if w is None else w
    Q = P + N * off[:, None]; Qs = Q.copy()
    for _ in range(iters):
        acc = np.zeros((nB, 3))
        for c in range(3): np.add.at(acc[:, c], _ea[:, 0], Qs[_ea[:, 1], c])
        Qs = 0.5 * Qs + 0.5 * acc / np.maximum(_deg, 1)[:, None]
    Qf = Q + wv[:, None] * (Qs - Q)
    lift = np.maximum(0, (((P + N * clear) - Qf) * N).sum(1))
    return Qf + N * (lift * wv)[:, None]
def mn(*a): return np.minimum.reduce([np.asarray(x, float) * np.ones(nB) for x in a])
def mx(*a): return np.maximum.reduce([np.asarray(x, float) * np.ones(nB) for x in a])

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
    def clip(self, f, off_fn, col_fn, edge=None, Qf=None):
        """f > 0 içindeki gövde yüzlerini al; f = 0 çizgisini kesen yüzleri o çizgide kırp (kesim köşeleri kenar boyunca eşit aralıklı olmaz ama çizgi düz kalır)."""
        cut = {}
        if Qf is None: Qf = surface(off_fn)
        def bv(v):
            if v not in self.bmap:
                self.bmap[v] = len(self.items); self.items.append((v, Qf[v] - P[v], col_fn(v)))
            return self.bmap[v]
        def cv(a, b):                      # a içeride, b dışarıda
            if (a, b) not in cut:
                t = f[a] / (f[a] - f[b])
                pos = Qf[a] + t * (Qf[b] - Qf[a])
                ref = a if t < 0.5 else b
                cut[(a, b)] = len(self.items); self.items.append((ref, pos - P[ref], edge or col_fn(a)))
            return cut[(a, b)]
        for fc in faces:
            ins = [f[v] > 0 for v in fc]
            if not any(ins): continue
            if all(ins): self.tris.append([bv(v) for v in fc]); continue
            poly = []
            for i, v in enumerate(fc):
                w = fc[(i + 1) % len(fc)]
                if f[v] > 0: poly.append(bv(v))
                if (f[v] > 0) != (f[w] > 0):
                    poly.append(cv(v, w) if f[v] > 0 else cv(w, v))
            for k in range(1, len(poly) - 1): self.tris.append([poly[0], poly[k], poly[k + 1]])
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

# ---- ortak alanlar ----
FRN = N[:, 2]
bk = smooth((-FRN + 0.1) / 0.6)                     # 0 ön, 1 arka (normalin z bileşeninden)
okS, strS = soft(OK), soft(~ishead)                 # askı: kemik değil konum belirler (delik/yırtık olmasın)
_t = (Y > 4.0) & (Y < 5.5) & (AX < 1.0); zc = Z[_t].mean()
fz = smooth((Z - zc) / 1.0 + 0.5)                   # 0 arka, 1 ön (konumdan, kenarda sıçramasın)
_h = (Y > -0.5) & (Y < 1.5) & (AX < 2.2) & ~isarm; zh = (Z[_h].max() + Z[_h].min()) / 2; hh = (Z[_h].max() - Z[_h].min()) / 2
bkz = smooth((zh + 0.15 * hh - Z) / (1.5 * hh) + 0.5)   # kalçada ön 0 -> arka 1; bel çizgisi yanlardan düz çapraz yükselir
LEGOK = ~isarm & ~ishead & ~isfoot & (AX < 2.7)     # uyluk + diz altı dahil (şort, tayt)
legS = soft(LEGOK)
hand = np.array([b.startswith(('finger', 'metacarpal')) for b in bone])
covS = soft(~ishead & ~isfoot & ~hand, 10)              # boyun, ayak ve eller dışında her yer
s_arm = (AX - 1.0) * 0.72 - (Y - 5.5) * 0.70        # kol ekseni boyunca uzaklık (omuz 0, bilek ~4.3)

def make(name, pieces, palette, off, col, edge=None):
    """pieces: alan listesi (birleşimi alınır); col(v, f): köşe rengi; kesim köşeleri 'trim' olur"""
    b = Builder(); f = mx(*pieces)
    b.clip(f, off if callable(off) else (lambda v: off), lambda v: col(v, f), edge=edge)
    return emit(name, b, palette)

# ====== bikini (kadın) ======
BIK = {'main': (214, 70, 104), 'trim': (150, 36, 66)}
def bikini():
    cup_top = 4.9 - 1.0 * smooth((AX - 0.45) / 0.85)                    # üçgen kap: iç üstte uçlu, dışa doğru iner
    f_cup = mn(okS, FRN * 3, AX - 0.3, 1.35 - AX, Y - 3.5, cup_top - Y)
    f_band = mn(okS, Y - 3.1, 3.5 - Y, 1.5 - AX)                        # göğüs altı bant
    f_strap = mn(strS, AX - 0.45, 1.0 - AX, 5.8 - Y, Y - (3.4 + 1.1 * fz))    # omuz askısı
    top_e = 0.8 - 0.3 * smooth(1 - AX / 1.0) + 1.0 * bkz                # alt: arkada bel çizgisi yükselir (popo çatalı örtülür)
    hip_cut = -0.6 + 0.85 * smooth(AX / 1.7)                            # bacak kesimi: ortada alçak, yanlarda yüksek
    f_bot = mn(okS, Y - hip_cut, top_e - Y, Y + 1.0)
    return make('adult_bikini', [f_cup, f_band, f_strap, f_bot], BIK, lambda v: 0.13 if Y[v] > 2 else 0.14,
                lambda v, f: 'trim' if (3.1 < Y[v] < 3.5 or Y[v] > 4.8 or (Y[v] < 2 and Y[v] > top_e[v] - 0.2)) else 'main')

# ====== mayo (kadın, tek parça) ======
SWF = {'main': (28, 82, 152), 'trim': (232, 238, 246), 'dark': (18, 54, 106)}
def swimsuit():
    hip_cut = -0.4 + 1.0 * smooth(AX / 1.7)
    # üst kenar: önde yuvarlak yaka, arkada derin sırt; kol çıkıntısında (|x|>1.1) kol yeri oyulur
    top_front = 4.55 + 0.85 * smooth((AX - 0.2) / 0.8)
    top_back = 4.0 + 1.4 * smooth((AX - 0.3) / 0.8)
    top = top_front * (1 - bk) + top_back * bk
    top = top - 1.4 * smooth((AX - 1.0) / 0.3)
    f_m = mn(okS, top - Y, Y - hip_cut, 1.75 - AX)
    f_s = mn(strS, AX - 0.45, 1.0 - AX, 5.8 - Y, Y - (4.0 + 0.5 * fz))        # omuz askısı
    return make('adult_swimsuit', [f_m, f_s], SWF, 0.13,
                lambda v, f: 'dark' if 2.75 < Y[v] < 3.05 else 'main')

# ====== erkek mayo (şort) ======
SWM = {'main': (24, 124, 156), 'trim': (240, 244, 246), 'band': (18, 84, 108)}
def trunks():
    top_e = 1.0 + 0.7 * bkz
    f = mn(okS, top_e - Y, Y + 2.75, 2.1 - AX)
    return make('adult_trunks', [f], SWM, 0.15,
                lambda v, ff: 'band' if Y[v] > top_e[v] - 0.35 else ('trim' if Y[v] < -2.55 else 'main'))

# ====== etekli elbiseler: gövde korseli + halka etek ======
def skirt_rings(y0, y1, n, m0, m1, flare=lambda t: t):
    out = []
    for i in range(n):
        t = i / (n - 1); y = y0 + (y1 - y0) * t
        xm, zmin, zmax = envelope(y)
        mg = m0 + (m1 - m0) * flare(t)
        out.append((y, 0.0, (zmin + zmax) / 2 + 0.05 * flare(t), xm + mg, (zmax - zmin) / 2 + mg * 0.9))
    return out

def dress(name, palette, f_body, col_body, rings, col_ring):
    b = Builder(); b.clip(f_body, lambda v: 0.12 if name == 'adult_beach_dress' else 0.13, col_body, edge=None)
    b.loft(rings, col_ring)
    return emit(name, b, palette)

# ====== plaj elbisesi (kadın, kısa, ince askılı) ======
BCH = {'main': (250, 214, 92), 'flower': (232, 96, 92), 'band': (46, 150, 160), 'strap': (232, 96, 92)}
def beach_dress():
    top_y = np.where(FRN >= 0, 5.0 - 0.45 * smooth(1 - AX / 0.9), 5.1) - 0.5 * smooth((AX - 1.1) / 0.2)
    f_m = mn(okS, top_y - Y, Y - 2.55, 1.6 - AX)
    f_s = mn(strS, AX - 0.45, 1.0 - AX, 5.8 - Y, Y - 4.8)
    f = mx(f_m, f_s)
    rings = skirt_rings(2.6, -3.4, 18, 0.12, 0.9, flare=lambda t: smooth((t - 0.1) / 0.9))
    def col(ri, k, K, pos):
        if ri < 2 or ri >= len(rings) - 2: return 'band'
        return 'flower' if k % 4 == 0 else 'main'
    return dress('adult_beach_dress', BCH, f, lambda v: 'strap' if (Y[v] >= 4.8 and 0.4 < AX[v] < 1.05) else ('band' if Y[v] < 2.95 else 'main'), rings, col)

# ====== gece elbisesi (kadın, straplez, uzun, balık kesimi) ======
EVE = {'main': (110, 18, 44), 'trim': (210, 170, 84), 'dark': (78, 10, 30)}
def evening_dress():
    top_y = np.where(FRN >= 0, 5.0 - 0.4 * smooth(1 - AX / 0.9), 5.15) - 0.5 * smooth((AX - 1.2) / 0.2)
    f = mn(okS, top_y - Y, Y - 2.55, 1.6 - AX)
    rings = skirt_rings(2.6, -7.5, 28, 0.2, 1.3, flare=lambda t: smooth((t - 0.6) / 0.4) ** 1.2)
    def col(ri, k, K, pos):
        if ri < 2 or ri >= len(rings) - 1: return 'trim'
        return 'main'
    return dress('adult_evening_dress', EVE, f, lambda v: 'trim' if (Y[v] > top_y[v] - 0.16 or 2.55 < Y[v] < 2.85) else 'main', rings, col)

# ====== TANKİNİ (kadın): askılı atlet üst + külot altı ======
TNK = {'main': (24, 150, 150), 'trim': (240, 246, 246), 'dark': (14, 96, 104)}
def tankini():
    top_f = 4.7 + 0.55 * smooth((AX - 0.2) / 0.8); top_b = 4.9 + 0.8 * smooth((AX - 0.3) / 0.8)
    top = (top_f * (1 - bk) + top_b * bk) - 1.4 * smooth((AX - 1.0) / 0.3)
    hem = 1.1 - 0.2 * smooth(AX / 1.5)
    f_t = mn(okS, top - Y, Y - hem, 1.75 - AX)
    f_s = mn(strS, AX - 0.45, 1.15 - AX, 5.8 - Y, Y - 4.6)
    top_e = 1.35 + 1.0 * bkz; hip_cut = -0.7 + 0.9 * smooth(AX / 1.7)
    f_b = mn(okS, Y - hip_cut, top_e - Y, Y + 1.1)
    b = Builder()
    b.clip(f_b, lambda v: 0.12, lambda v: 'dark')                   # altı: üstün altında kalır
    b.bmap = {}
    b.clip(mx(f_t, f_s), lambda v: 0.17, lambda v: 'main')          # üst: dışta (ayrı köşe seti)
    return emit('adult_tankini', b, TNK)

# ====== ŞORT + YÜZME ÜSTÜ (kadın): spor yüzme sütyeni + deniz şortu ======
SPS = {'main': (232, 92, 70), 'trim': (250, 244, 236), 'short': (30, 52, 96), 'band': (22, 36, 72)}
def swim_set():
    top = (4.95 - 0.3 * smooth(1 - AX / 0.9)) - 1.3 * smooth((AX - 1.05) / 0.25)
    f_t = mn(okS, top - Y, Y - 3.1, 1.7 - AX)
    f_s = mn(strS, AX - 0.5, 1.1 - AX, 5.8 - Y, Y - (4.0 + 0.6 * fz))
    f_sh = mn(legS, 1.05 + 0.8 * bkz - Y, Y + 2.3, 2.4 - AX)
    b = Builder()
    b.clip(f_sh, lambda v: 0.16, lambda v: 'band' if Y[v] > 0.7 + 0.8 * bkz[v] - 0.3 else 'short')
    b.bmap = {}
    b.clip(mx(f_t, f_s), lambda v: 0.14, lambda v: 'main')
    return emit('adult_swim_set', b, SPS)

# ====== HAŞEMA: bol uzun kollu tunik (yüksek yaka) + A kesim etek + dar tayt ======
HEADONLY = np.array([b.startswith(HEADN) and not b.startswith(('neck', 'levator')) for b in bone])
hcovS = soft(~HEADONLY & ~isfoot & ~hand)                      # boyun dahil (yüksek yaka)
LOOSE = np.ones(nB)
def hasema(name, palette, hem, m1, col_tunic, col_legs, edge):
    b = Builder()
    legs = mn(legS, 1.4 + 0.6 * bkz - Y, Y + 6.95, 2.7 - AX)        # dar tayt: bele kadar, tunik altında kalır
    b.clip(legs, lambda v: 0.09, lambda v: col_legs, edge=edge)
    b.bmap = {}
    sleeve = np.where(isarm, 4.2 - s_arm, 9.0)
    bod = mn(hcovS, sleeve, Y + 0.3, 6.3 - Y)                        # gövde + uzun kollar + boyun; etek halkaları aşağıyı örter
    Qb = surface(0.3, w=LOOSE, iters=45, clear=0.28)                  # bol: göğüs ucu, göbek izi, bel hattı görünmez
    b.clip(bod, 0.3, lambda v: edge if ((isarm[v] and s_arm[v] > 3.85) or Y[v] > 6.1) else col_tunic, Qf=Qb)   # kenar rengi yalnızca manşet ve yakada
    rings = skirt_rings(0.9, hem, 16, 0.2, m1, flare=lambda t: smooth(t * 1.15))
    b.loft(rings, lambda ri, k, K, pos: col_tunic)
    return emit(name, b, palette)

HSF = {'main': (28, 110, 120), 'trim': (236, 240, 242), 'dark': (18, 56, 70)}
def burkini(): return hasema('adult_burkini', HSF, -3.0, 1.15, 'main', 'dark', 'trim')

# ====== UZUN DENİZ ŞORTU (erkek) ======
BRD = {'main': (232, 130, 40), 'trim': (250, 244, 236), 'band': (28, 40, 80), 'stripe': (28, 40, 80)}
def boardshorts():
    top_e = 1.0 + 0.7 * bkz
    f = mn(legS, top_e - Y, Y + 4.1, 2.6 - AX)
    return make('adult_boardshorts', [f], BRD, 0.17,
                lambda v, ff: 'band' if Y[v] > top_e[v] - 0.35 else ('stripe' if Y[v] < -3.65 else 'main'))

# ====== YÜZME TİŞÖRTÜ + ŞORT (erkek): kısa kollu yüzme tişörtü, diz üstü şort ======
SSH = {'main': (36, 150, 200), 'trim': (240, 244, 246), 'short': (28, 40, 80), 'band': (18, 28, 60)}
def swim_shirt():
    sleeve = np.where(isarm, 1.8 - s_arm, 9.0)
    f_t = mn(covS, sleeve, Y - 0.55, 9.0 - 0 * Y)
    top_e = 1.0 + 0.7 * bkz
    f_sh = mn(legS, top_e - Y, Y + 3.3, 2.5 - AX)
    b = Builder()
    b.clip(f_sh, lambda v: 0.13, lambda v: 'band' if Y[v] > top_e[v] - 0.35 else 'short')
    b.bmap = {}
    b.clip(f_t, lambda v: 0.17, lambda v: 'main')
    return emit('adult_swim_shirt', b, SSH)

HSM = {'main': (22, 40, 84), 'trim': (236, 240, 242), 'stripe': (232, 110, 36), 'dark': (14, 26, 58)}
def rashsuit(): return hasema('adult_rashsuit', HSM, -2.2, 0.8, 'main', 'dark', 'stripe')

res = {}
for fn in (bikini, swimsuit, trunks, beach_dress, evening_dress, tankini, swim_set, burkini, boardshorts, swim_shirt, rashsuit): res[fn.__name__] = fn()

# ---- önizleme: ön ve yan, düz gölgeli, gövde gri ----
if PREV:
    from PIL import ImageDraw
    os.makedirs(PREV, exist_ok=True)
    def render(polys_list, path):
        W = 420; im = Image.new('RGB', (W * 3, 760), (60, 66, 76)); d = ImageDraw.Draw(im); SC = 38
        for view in (0, 1, 2):
            ox = view * W + W // 2; polys = []
            for pos, cols, fs, base in polys_list:
                for f in fs:
                    q = pos[f]; nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= (np.linalg.norm(nn) + 1e-9)
                    axis = np.array([0, 0, 1.0]) if view == 0 else (np.array([1.0, 0, 0]) if view == 1 else np.array([0, 0, -1.0]))
                    if nn @ axis < 0: nn = -nn
                    depth = (q @ axis).mean() + (0 if base else 0.01)
                    c = (cols[f].mean(0) if cols is not None else np.array([150, 140, 135])) * (0.55 + 0.45 * abs(nn @ axis))
                    pts = [(ox + (p[0] if view == 0 else (-p[2] if view == 1 else -p[0])) * SC, 700 - (p[1] + 8.5) * SC) for p in q]
                    polys.append((depth, pts, tuple(int(max(0, min(255, k))) for k in c)))
            for depth, pts, c in sorted(polys, key=lambda t: t[0]): d.polygon(pts, fill=c)
        im.save(path)
    bodyfaces = [np.array(f) for f in faces]
    for key, (pos, cols, tris) in res.items():
        render([(P, None, bodyfaces, True), (pos, cols, [np.array(t) for t in tris], False)], os.path.join(PREV, key + '.png'))
